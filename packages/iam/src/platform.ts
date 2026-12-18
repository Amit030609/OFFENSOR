/**
 * Platform Super Admin control plane (OPS-1).
 *
 * This module implements platform administration — the founder / super-admin
 * capability that operates ABOVE individual organizations. It is deliberately
 * separate from tenant RBAC/ABAC:
 *
 *   - A platform admin is a `users` row (so password hashing and credentials are
 *     reused) marked by a `platform_admins` record. It is NOT an org membership
 *     and confers no access to a tenant's customer data by default.
 *   - Platform auth uses its own session table and its own login endpoint, so a
 *     tenant token can never be mistaken for a platform token and vice-versa.
 *   - Every platform action is appended to the immutable `platform_admin_events`
 *     log.
 *   - The initial founder account is created only through a single-use bootstrap
 *     that requires a secret the founder supplies out-of-band AND the absence of
 *     any existing platform admin. There is no self-service elevation path, and
 *     nothing here hardcodes a credential.
 */

import { randomBytes, createHash, timingSafeEqual } from "node:crypto";
import {
  idType,
  UserId,
  type Clock,
  systemClock,
} from "@offensor/platform-core";
import { withAdmin, type Querier } from "@offensor/data";
import { hashPassword, verifyPassword, WeakPasswordError } from "./password.js";
import { TokenService } from "./tokens.js";
import { verifyTotp } from "./platform-mfa.js";

// ---------------------------------------------------------------------------
// Typed ids
// ---------------------------------------------------------------------------
export const PlatformAdminId = idType<"PlatformAdminId">("padm");
export type PlatformAdminIdT = ReturnType<typeof PlatformAdminId.generate>;
export const PlatformSessionId = idType<"PlatformSessionId">("psess");
export const PlatformEventId = idType<"PlatformEventId">("pevt");

function generateUserId(): string {
  return UserId.generate() as string;
}

// ---------------------------------------------------------------------------
// Errors
// ---------------------------------------------------------------------------
export class InvalidPlatformCredentialsError extends Error {
  readonly status = 401;
  constructor(message = "invalid platform credentials") {
    super(message);
    this.name = "InvalidPlatformCredentialsError";
  }
}

export class BootstrapError extends Error {
  readonly status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.name = "BootstrapError";
    this.status = status;
  }
}

/** Thrown when the password is correct but a (further) MFA code is required. */
export class MfaRequiredError extends Error {
  readonly status = 401;
  constructor(message = "multi-factor authentication code required") {
    super(message);
    this.name = "MfaRequiredError";
  }
}

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------
export interface PlatformAdmin {
  id: string;
  userId: string;
  email: string;
  displayName: string;
  status: "active" | "suspended";
  isFounder: boolean;
  mfaEnabled: boolean;
  createdAt: string;
}

export interface ResolvedPlatformSession {
  sessionId: string;
  adminId: string;
  userId: string;
  email: string;
}

export interface PlatformOverview {
  generatedAt: string;
  organizations: { total: number; active: number; suspended: number; closed: number };
  users: { total: number; active: number; disabled: number };
  memberships: number;
  platformAdmins: { total: number; active: number };
  recentAdminActions: number; // platform events in the last 24h
  database: { reachable: boolean };
}

export interface PlatformEventInput {
  actorAdminId: string | null;
  actorLabel: string;
  action: string;
  targetType?: string;
  targetId?: string;
  outcome?: "success" | "failure" | "allow" | "deny";
  metadata?: Record<string, unknown>;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
function sha256(s: string): string {
  return createHash("sha256").update(s, "utf8").digest("hex");
}

/** Constant-time string compare that tolerates differing lengths. */
function safeEqualHex(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ab.length !== bb.length) return false;
  return timingSafeEqual(ab, bb);
}

// A well-formed dummy hash so login timing is uniform whether or not the
// account exists. Computed once, lazily.
let dummyHashPromise: Promise<string> | null = null;
function dummyHash(): Promise<string> {
  if (!dummyHashPromise) {
    dummyHashPromise = hashPassword(randomBytes(24).toString("hex"));
  }
  return dummyHashPromise;
}

/** Append a platform-admin event on an existing owner-role querier. */
export async function appendPlatformEventIn(db: Querier, e: PlatformEventInput): Promise<void> {
  await db.query(
    `INSERT INTO platform_admin_events
       (id, actor_admin_id, actor_label, action, target_type, target_id, outcome, metadata)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
    [
      PlatformEventId.generate(),
      e.actorAdminId,
      e.actorLabel,
      e.action,
      e.targetType ?? null,
      e.targetId ?? null,
      e.outcome ?? "success",
      JSON.stringify(e.metadata ?? {}),
    ],
  );
}

/** Append a platform-admin event in its own transaction. */
export async function appendPlatformEvent(e: PlatformEventInput): Promise<void> {
  await withAdmin((db) => appendPlatformEventIn(db, e));
}

interface AdminRow {
  id: string;
  user_id: string;
  email: string;
  display_name: string;
  status: "active" | "suspended";
  is_founder: boolean;
  mfa_enabled: boolean;
  created_at: Date;
}

function toAdmin(r: AdminRow): PlatformAdmin {
  return {
    id: r.id,
    userId: r.user_id,
    email: r.email,
    displayName: r.display_name,
    status: r.status,
    isFounder: r.is_founder,
    mfaEnabled: r.mfa_enabled,
    createdAt: r.created_at.toISOString(),
  };
}

async function activeAdminCountIn(db: Querier): Promise<number> {
  const row = await db.one<{ n: number }>(
    `SELECT count(*)::int AS n FROM platform_admins WHERE status = 'active'`,
  );
  return row.n;
}

// ---------------------------------------------------------------------------
// Bootstrap (single-use founder provisioning)
// ---------------------------------------------------------------------------

export interface BootstrapInitResult {
  token: string; // plaintext — shown ONCE, never stored
  createdAt: string;
}

/**
 * Generate (or regenerate, while no admin yet exists) the single-use bootstrap
 * secret. Stores only its hash. Refuses once any active platform admin exists —
 * the control plane is already provisioned and must not be re-opened.
 * Returns the plaintext token for the operator to keep; it is never persisted.
 */
export async function initBootstrap(): Promise<BootstrapInitResult> {
  return withAdmin(async (db) => {
    if ((await activeAdminCountIn(db)) > 0) {
      throw new BootstrapError(
        "a platform admin already exists; bootstrap is closed",
        409,
      );
    }
    const token = randomBytes(32).toString("base64url");
    const row = await db.one<{ created_at: Date }>(
      `INSERT INTO platform_bootstrap (id, token_hash, created_at)
       VALUES ('singleton', $1, now())
       ON CONFLICT (id) DO UPDATE SET token_hash = EXCLUDED.token_hash,
                                      created_at = now(),
                                      consumed_at = NULL,
                                      consumed_by = NULL
       RETURNING created_at`,
      [sha256(token)],
    );
    return { token, createdAt: row.created_at.toISOString() };
  });
}

export interface ConsumeBootstrapInput {
  token: string;
  email: string;
  password: string;
  displayName: string;
}

/**
 * Consume the single-use bootstrap to create the founder platform admin.
 * Guards:
 *   - refuses if any active platform admin already exists;
 *   - requires a bootstrap row that has not been consumed;
 *   - verifies the supplied token against the stored hash (constant time);
 *   - enforces the password strength policy.
 * On success the bootstrap row is marked consumed and cannot be reused.
 */
export async function consumeBootstrap(input: ConsumeBootstrapInput): Promise<PlatformAdmin> {
  const email = input.email.trim().toLowerCase();
  const displayName = input.displayName.trim();
  if (!email.includes("@")) throw new BootstrapError("a valid email is required");
  if (!displayName) throw new BootstrapError("a display name is required");
  // Fail closed on weak passwords before touching the database.
  if (input.password.length < 12) {
    throw new WeakPasswordError("founder password must be at least 12 characters");
  }

  const passwordHash = await hashPassword(input.password);

  try {
    return await withAdmin(async (db) => {
    if ((await activeAdminCountIn(db)) > 0) {
      throw new BootstrapError("a platform admin already exists; bootstrap is closed", 409);
    }
    const boot = await db.maybeOne<{ token_hash: string; consumed_at: Date | null }>(
      `SELECT token_hash, consumed_at FROM platform_bootstrap WHERE id = 'singleton'`,
    );
    if (!boot) throw new BootstrapError("bootstrap has not been initialised", 409);
    if (boot.consumed_at !== null) throw new BootstrapError("bootstrap has already been used", 409);
    if (!safeEqualHex(boot.token_hash, sha256(input.token))) {
      // Thrown here, logged in a separate transaction below so the audit of the
      // failed attempt survives this transaction's rollback.
      throw new BootstrapError("invalid bootstrap token", 401);
    }

    // Reuse an existing user row for this email if present, else create one.
    const existing = await db.maybeOne<{ id: string }>(
      `SELECT id FROM users WHERE email = $1`,
      [email],
    );
    let userId: string;
    if (existing) {
      userId = existing.id;
    } else {
      userId = generateUserId();
      await db.query(
        `INSERT INTO users (id, email, display_name, status) VALUES ($1,$2,$3,'active')`,
        [userId, email, displayName],
      );
    }
    await db.query(
      `INSERT INTO user_credentials (user_id, password_hash) VALUES ($1,$2)
       ON CONFLICT (user_id) DO UPDATE SET password_hash = EXCLUDED.password_hash`,
      [userId, passwordHash],
    );

    const adminId = PlatformAdminId.generate();
    const row = await db.one<AdminRow>(
      `INSERT INTO platform_admins (id, user_id, status, is_founder)
       VALUES ($1,$2,'active',true)
       RETURNING id, user_id,
                 (SELECT email FROM users WHERE id = $2) AS email,
                 (SELECT display_name FROM users WHERE id = $2) AS display_name,
                 status, is_founder, mfa_enabled, created_at`,
      [adminId, userId],
    );
    await db.query(
      `UPDATE platform_bootstrap SET consumed_at = now(), consumed_by = $1 WHERE id = 'singleton'`,
      [adminId],
    );
    await appendPlatformEventIn(db, {
      actorAdminId: adminId,
      actorLabel: email,
      action: "platform:bootstrap",
      targetType: "platform_admin",
      targetId: adminId,
      outcome: "success",
      metadata: { founder: true },
    });
    return toAdmin(row);
    });
  } catch (e) {
    // Record a denied bootstrap attempt (bad token) in its own transaction, so
    // the audit trail of the failure is not lost to the rollback above.
    if (e instanceof BootstrapError && e.status === 401) {
      await appendPlatformEvent({
        actorAdminId: null,
        actorLabel: "bootstrap",
        action: "platform:bootstrap",
        outcome: "deny",
        metadata: { reason: "bad_token", email },
      });
    }
    throw e;
  }
}

// ---------------------------------------------------------------------------
// Platform authentication
// ---------------------------------------------------------------------------

const PLATFORM_SENTINEL_ORG = "platform";
export const DEFAULT_PLATFORM_SESSION_TTL_MS = 8 * 60 * 60 * 1000; // 8 hours

export interface PlatformLoginResult {
  token: string;
  admin: PlatformAdmin;
}

export class PlatformAuthService {
  readonly #tokens: TokenService;
  readonly #clock: Clock;

  constructor(tokens: TokenService, clock: Clock = systemClock) {
    this.#tokens = tokens;
    this.#clock = clock;
  }

  async login(
    email: string,
    password: string,
    mfaCode?: string,
    ttlMs: number = DEFAULT_PLATFORM_SESSION_TTL_MS,
  ): Promise<PlatformLoginResult> {
    const normalized = email.trim().toLowerCase();
    const result = await withAdmin(async (db) => {
      const row = await db.maybeOne<AdminRow & { password_hash: string | null; mfa_secret: string | null }>(
        `SELECT pa.id, pa.user_id, u.email, u.display_name, pa.status,
                pa.is_founder, pa.mfa_enabled, pa.mfa_secret, pa.created_at, c.password_hash
         FROM platform_admins pa
         JOIN users u ON u.id = pa.user_id
         LEFT JOIN user_credentials c ON c.user_id = pa.user_id
         WHERE u.email = $1`,
        [normalized],
      );
      // Always run a verification to keep timing uniform.
      const hash = row?.password_hash ?? (await dummyHash());
      const ok = await verifyPassword(password, hash);
      if (!row || row.password_hash === null || row.status !== "active" || !ok) {
        await appendPlatformEventIn(db, {
          actorAdminId: row?.id ?? null,
          actorLabel: normalized,
          action: "platform:login",
          outcome: "deny",
          metadata: { reason: row ? "bad_password_or_suspended" : "unknown" },
        });
        return null;
      }

      // MFA gate: password is correct; if MFA is enabled a valid TOTP is needed.
      if (row.mfa_enabled && row.mfa_secret) {
        if (!mfaCode) {
          return { mfaRequired: true as const };
        }
        if (!verifyTotp(row.mfa_secret, mfaCode)) {
          await appendPlatformEventIn(db, {
            actorAdminId: row.id,
            actorLabel: normalized,
            action: "platform:login",
            outcome: "deny",
            metadata: { reason: "bad_mfa_code" },
          });
          return { badMfa: true as const };
        }
      }

      const sessionId = PlatformSessionId.generate();
      const now = this.#clock.now();
      const expiresAt = new Date(now + ttlMs);
      const token = this.#tokens.sign({
        sid: sessionId,
        uid: row.user_id,
        oid: PLATFORM_SENTINEL_ORG,
        exp: expiresAt.getTime(),
      });
      await db.query(
        `INSERT INTO platform_sessions (id, admin_id, token_hash, issued_at, expires_at)
         VALUES ($1,$2,$3, to_timestamp($4 / 1000.0), $5)`,
        [sessionId, row.id, sha256(token), now, expiresAt],
      );
      await appendPlatformEventIn(db, {
        actorAdminId: row.id,
        actorLabel: normalized,
        action: "platform:login",
        outcome: "success",
      });
      return { token, admin: toAdmin(row) };
    });

    if (!result) throw new InvalidPlatformCredentialsError();
    if ("mfaRequired" in result) throw new MfaRequiredError();
    if ("badMfa" in result) throw new InvalidPlatformCredentialsError("invalid authentication code");
    return result;
  }

  /** Resolve a platform token to a live platform session, or null. */
  async resolve(token: string): Promise<ResolvedPlatformSession | null> {
    const v = this.#tokens.verify(token);
    if (!v.ok) return null;
    if (v.payload.oid !== PLATFORM_SENTINEL_ORG) return null; // not a platform token
    return withAdmin(async (db) => {
      const row = await db.maybeOne<{
        id: string;
        admin_id: string;
        token_hash: string;
        expires_at: Date;
        revoked_at: Date | null;
        admin_status: string;
        email: string;
      }>(
        `SELECT ps.id, ps.admin_id, ps.token_hash, ps.expires_at, ps.revoked_at,
                pa.status AS admin_status, u.email
         FROM platform_sessions ps
         JOIN platform_admins pa ON pa.id = ps.admin_id
         JOIN users u ON u.id = pa.user_id
         WHERE ps.id = $1`,
        [v.payload.sid],
      );
      if (!row || row.revoked_at !== null) return null;
      if (row.admin_status !== "active") return null;
      if (row.expires_at.getTime() <= this.#clock.now()) return null;
      if (!safeEqualHex(row.token_hash, sha256(token))) return null;
      return {
        sessionId: row.id,
        adminId: row.admin_id,
        userId: v.payload.uid,
        email: row.email,
      };
    });
  }

  async logout(sessionId: string): Promise<void> {
    await withAdmin((db) =>
      db.query(
        `UPDATE platform_sessions SET revoked_at = now() WHERE id = $1 AND revoked_at IS NULL`,
        [sessionId],
      ),
    );
  }

  async me(adminId: string): Promise<PlatformAdmin | null> {
    return withAdmin(async (db) => {
      const row = await db.maybeOne<AdminRow>(
        `SELECT pa.id, pa.user_id, u.email, u.display_name, pa.status,
                pa.is_founder, pa.mfa_enabled, pa.created_at
         FROM platform_admins pa JOIN users u ON u.id = pa.user_id
         WHERE pa.id = $1`,
        [adminId],
      );
      return row ? toAdmin(row) : null;
    });
  }
}

// ---------------------------------------------------------------------------
// Platform overview (cross-tenant aggregates — counts only, never customer data)
// ---------------------------------------------------------------------------

/**
 * Aggregate platform health. Reads only non-sensitive metadata and COUNTS via
 * the owner role; it never returns a tenant's security findings, assets or
 * other customer data. Every field here is a real count from the live database.
 */
export async function platformOverview(): Promise<PlatformOverview> {
  return withAdmin(async (db) => {
    const orgs = await db.one<{ total: number; active: number; suspended: number; closed: number }>(
      `SELECT count(*)::int AS total,
              count(*) FILTER (WHERE status = 'active')::int AS active,
              count(*) FILTER (WHERE status = 'suspended')::int AS suspended,
              count(*) FILTER (WHERE status = 'closed')::int AS closed
       FROM organizations`,
    );
    const users = await db.one<{ total: number; active: number; disabled: number }>(
      `SELECT count(*)::int AS total,
              count(*) FILTER (WHERE status = 'active')::int AS active,
              count(*) FILTER (WHERE status = 'disabled')::int AS disabled
       FROM users`,
    );
    const mem = await db.one<{ n: number }>(`SELECT count(*)::int AS n FROM org_memberships`);
    const admins = await db.one<{ total: number; active: number }>(
      `SELECT count(*)::int AS total,
              count(*) FILTER (WHERE status = 'active')::int AS active
       FROM platform_admins`,
    );
    const recent = await db.one<{ n: number }>(
      `SELECT count(*)::int AS n FROM platform_admin_events WHERE at > now() - interval '24 hours'`,
    );
    return {
      generatedAt: new Date().toISOString(),
      organizations: orgs,
      users,
      memberships: mem.n,
      platformAdmins: admins,
      recentAdminActions: recent.n,
      database: { reachable: true },
    };
  });
}

/** List recent platform-admin events (for the security/audit view). */
export interface PlatformEvent {
  id: string;
  actorLabel: string;
  action: string;
  targetType: string | null;
  targetId: string | null;
  outcome: string;
  metadata: Record<string, unknown>;
  at: string;
}

export async function listPlatformEvents(limit = 100): Promise<PlatformEvent[]> {
  const capped = Math.max(1, Math.min(500, Math.floor(limit)));
  return withAdmin(async (db) => {
    const rows = await db.query<{
      id: string;
      actor_label: string;
      action: string;
      target_type: string | null;
      target_id: string | null;
      outcome: string;
      metadata: Record<string, unknown>;
      at: Date;
    }>(
      `SELECT id, actor_label, action, target_type, target_id, outcome, metadata, at
       FROM platform_admin_events ORDER BY at DESC LIMIT $1`,
      [capped],
    );
    return rows.map((r) => ({
      id: r.id,
      actorLabel: r.actor_label,
      action: r.action,
      targetType: r.target_type,
      targetId: r.target_id,
      outcome: r.outcome,
      metadata: r.metadata ?? {},
      at: r.at.toISOString(),
    }));
  });
}
