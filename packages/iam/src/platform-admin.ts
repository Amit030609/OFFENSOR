/**
 * Platform Super Admin management operations (OPS-2a).
 *
 * Cross-tenant organisation and user administration performed by a platform
 * admin, plus MFA enrolment and account recovery. Every operation runs through
 * the owner-role control plane (withAdmin) and is audited to
 * platform_admin_events. These functions READ and WRITE tenant metadata
 * (organisations, memberships, user status) on the founder's behalf — they do
 * NOT read a tenant's security findings or other customer data.
 *
 * All callers are authenticated as a platform admin at the API layer; the
 * `actor` passed here is recorded in the audit trail.
 */

import { randomBytes, createHash, timingSafeEqual } from "node:crypto";
import { UserId, MembershipId } from "@offensor/platform-core";
import { withAdmin, createOrganization } from "@offensor/data";
import { hashPassword } from "./password.js";
import { isRole, type Role } from "./rbac.js";
import { appendPlatformEventIn, BootstrapError } from "./platform.js";
import { generateTotpSecret, otpauthUri, verifyTotp } from "./platform-mfa.js";

export interface PlatformActor {
  adminId: string;
  label: string; // email
}

function sha256(s: string): string {
  return createHash("sha256").update(s, "utf8").digest("hex");
}
function safeEqualHex(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && timingSafeEqual(ab, bb);
}

// ---------------------------------------------------------------------------
// Organisations
// ---------------------------------------------------------------------------
export interface PlatformOrg {
  id: string;
  name: string;
  slug: string;
  status: "active" | "suspended" | "closed";
  userCount: number;
  createdAt: string;
}

export interface PlatformOrgDetail extends PlatformOrg {
  workspaces: number;
  users: Array<{ id: string; email: string; displayName: string; status: string; role: Role }>;
}

interface OrgRow {
  id: string;
  name: string;
  slug: string;
  status: "active" | "suspended" | "closed";
  user_count: number;
  created_at: Date;
}

function toOrg(r: OrgRow): PlatformOrg {
  return {
    id: r.id,
    name: r.name,
    slug: r.slug,
    status: r.status,
    userCount: r.user_count,
    createdAt: r.created_at.toISOString(),
  };
}

export async function listOrganizations(): Promise<PlatformOrg[]> {
  return withAdmin(async (db) => {
    const rows = await db.query<OrgRow>(
      `SELECT o.id, o.name, o.slug, o.status, o.created_at,
              (SELECT count(*)::int FROM org_memberships m WHERE m.org_id = o.id) AS user_count
       FROM organizations o ORDER BY o.created_at DESC`,
    );
    return rows.map(toOrg);
  });
}

export async function getOrganizationDetail(orgId: string): Promise<PlatformOrgDetail | null> {
  return withAdmin(async (db) => {
    const org = await db.maybeOne<OrgRow>(
      `SELECT o.id, o.name, o.slug, o.status, o.created_at,
              (SELECT count(*)::int FROM org_memberships m WHERE m.org_id = o.id) AS user_count
       FROM organizations o WHERE o.id = $1`,
      [orgId],
    );
    if (!org) return null;
    const ws = await db.one<{ n: number }>(
      `SELECT count(*)::int AS n FROM workspaces WHERE org_id = $1`,
      [orgId],
    );
    const users = await db.query<{ id: string; email: string; display_name: string; status: string; role: string }>(
      `SELECT u.id, u.email, u.display_name, u.status, m.role
       FROM org_memberships m JOIN users u ON u.id = m.user_id
       WHERE m.org_id = $1 ORDER BY u.email`,
      [orgId],
    );
    return {
      ...toOrg(org),
      workspaces: ws.n,
      users: users.map((u) => ({ id: u.id, email: u.email, displayName: u.display_name, status: u.status, role: u.role as Role })),
    };
  });
}

export interface CreateOrgInput {
  name: string;
  slug: string;
}

export async function createOrganizationAsPlatform(actor: PlatformActor, input: CreateOrgInput): Promise<PlatformOrg> {
  const name = input.name.trim();
  const slug = input.slug.trim().toLowerCase();
  if (!name) throw new BootstrapError("organisation name is required");
  if (!/^[a-z0-9][a-z0-9-]{1,48}[a-z0-9]$/.test(slug)) {
    throw new BootstrapError("slug must be 3-50 chars: lowercase letters, digits and hyphens");
  }
  const org = await createOrganization({ name, slug });
  await withAdmin((db) =>
    appendPlatformEventIn(db, {
      actorAdminId: actor.adminId,
      actorLabel: actor.label,
      action: "platform:org.create",
      targetType: "organization",
      targetId: org.id,
      metadata: { name, slug },
    }),
  );
  const detail = await getOrganizationDetail(org.id);
  return detail!;
}

export async function updateOrganization(actor: PlatformActor, orgId: string, name: string): Promise<PlatformOrg> {
  const trimmed = name.trim();
  if (!trimmed) throw new BootstrapError("organisation name is required");
  return withAdmin(async (db) => {
    const row = await db.maybeOne<OrgRow>(
      `UPDATE organizations SET name = $2, updated_at = now() WHERE id = $1
       RETURNING id, name, slug, status, created_at,
                 (SELECT count(*)::int FROM org_memberships m WHERE m.org_id = organizations.id) AS user_count`,
      [orgId, trimmed],
    );
    if (!row) throw new BootstrapError("organisation not found", 404);
    await appendPlatformEventIn(db, {
      actorAdminId: actor.adminId,
      actorLabel: actor.label,
      action: "platform:org.update",
      targetType: "organization",
      targetId: orgId,
      metadata: { name: trimmed },
    });
    return toOrg(row);
  });
}

export async function setOrganizationStatus(
  actor: PlatformActor,
  orgId: string,
  status: "active" | "suspended" | "closed",
): Promise<PlatformOrg> {
  if (!["active", "suspended", "closed"].includes(status)) throw new BootstrapError("invalid status");
  return withAdmin(async (db) => {
    const row = await db.maybeOne<OrgRow>(
      `UPDATE organizations SET status = $2, updated_at = now() WHERE id = $1
       RETURNING id, name, slug, status, created_at,
                 (SELECT count(*)::int FROM org_memberships m WHERE m.org_id = organizations.id) AS user_count`,
      [orgId, status],
    );
    if (!row) throw new BootstrapError("organisation not found", 404);
    // Suspending an org revokes its users' live sessions as a safety measure.
    if (status !== "active") {
      await db.query(
        `UPDATE sessions SET revoked_at = now()
         WHERE org_id = $1 AND revoked_at IS NULL`,
        [orgId],
      );
    }
    await appendPlatformEventIn(db, {
      actorAdminId: actor.adminId,
      actorLabel: actor.label,
      action: `platform:org.${status === "active" ? "activate" : status === "suspended" ? "suspend" : "close"}`,
      targetType: "organization",
      targetId: orgId,
      metadata: { status },
    });
    return toOrg(row);
  });
}

// ---------------------------------------------------------------------------
// Users / memberships (cross-tenant, via the control plane)
// ---------------------------------------------------------------------------
export interface InvitedUser {
  id: string;
  email: string;
  displayName: string;
  status: string;
  role: Role;
  initialPasswordSet: boolean;
}

export interface InviteUserInput {
  orgId: string;
  email: string;
  displayName: string;
  role: Role;
  initialPassword: string;
}

/**
 * Provision a user into an organisation. Finds or creates the global user
 * identity, sets an initial admin-chosen password where the user is new, and
 * attaches a membership. (Email-based self-service invitations await the mail
 * service; this is the honest interim, as in M8.5.)
 */
export async function inviteUserToOrg(actor: PlatformActor, input: InviteUserInput): Promise<InvitedUser> {
  const email = input.email.trim().toLowerCase();
  const displayName = input.displayName.trim();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new BootstrapError("invalid email");
  if (!displayName) throw new BootstrapError("display name is required");
  if (!isRole(input.role)) throw new BootstrapError("unknown role");
  if (input.initialPassword.length < 10) throw new BootstrapError("initial password must be at least 10 characters");

  const passwordHash = await hashPassword(input.initialPassword);

  return withAdmin(async (db) => {
    const org = await db.maybeOne<{ id: string }>(`SELECT id FROM organizations WHERE id = $1`, [input.orgId]);
    if (!org) throw new BootstrapError("organisation not found", 404);

    let userId: string;
    let newUser = false;
    const existing = await db.maybeOne<{ id: string }>(`SELECT id FROM users WHERE email = $1`, [email]);
    if (existing) {
      userId = existing.id;
    } else {
      userId = UserId.generate() as string;
      newUser = true;
      await db.query(`INSERT INTO users (id, email, display_name, status) VALUES ($1,$2,$3,'active')`, [userId, email, displayName]);
      await db.query(`INSERT INTO user_credentials (user_id, password_hash) VALUES ($1,$2)`, [userId, passwordHash]);
    }

    const already = await db.maybeOne<{ role: string }>(
      `SELECT role FROM org_memberships WHERE org_id = $1 AND user_id = $2`,
      [input.orgId, userId],
    );
    if (already) throw new BootstrapError("user is already a member of this organisation", 409);

    await db.query(
      `INSERT INTO org_memberships (id, org_id, user_id, role) VALUES ($1,$2,$3,$4)`,
      [MembershipId.generate(), input.orgId, userId, input.role],
    );
    await appendPlatformEventIn(db, {
      actorAdminId: actor.adminId,
      actorLabel: actor.label,
      action: "platform:user.invite",
      targetType: "user",
      targetId: userId,
      metadata: { orgId: input.orgId, role: input.role, newUser },
    });
    return { id: userId, email, displayName, status: "active", role: input.role, initialPasswordSet: newUser };
  });
}

export async function setMemberRole(actor: PlatformActor, orgId: string, userId: string, role: Role): Promise<void> {
  if (!isRole(role)) throw new BootstrapError("unknown role");
  await withAdmin(async (db) => {
    const current = await db.maybeOne<{ role: string }>(
      `SELECT role FROM org_memberships WHERE org_id = $1 AND user_id = $2`,
      [orgId, userId],
    );
    if (!current) throw new BootstrapError("membership not found", 404);
    if (current.role === "owner" && role !== "owner") {
      const owners = await db.one<{ n: number }>(
        `SELECT count(*)::int AS n FROM org_memberships WHERE org_id = $1 AND role = 'owner'`,
        [orgId],
      );
      if (owners.n <= 1) throw new BootstrapError("cannot demote the last remaining owner", 409);
    }
    await db.query(`UPDATE org_memberships SET role = $3 WHERE org_id = $1 AND user_id = $2`, [orgId, userId, role]);
    await appendPlatformEventIn(db, {
      actorAdminId: actor.adminId,
      actorLabel: actor.label,
      action: "platform:user.role",
      targetType: "user",
      targetId: userId,
      metadata: { orgId, role },
    });
  });
}

export async function setUserStatus(actor: PlatformActor, userId: string, status: "active" | "disabled"): Promise<void> {
  if (!["active", "disabled"].includes(status)) throw new BootstrapError("invalid status");
  await withAdmin(async (db) => {
    const row = await db.maybeOne<{ id: string }>(`UPDATE users SET status = $2 WHERE id = $1 RETURNING id`, [userId, status]);
    if (!row) throw new BootstrapError("user not found", 404);
    if (status === "disabled") {
      await db.query(`UPDATE sessions SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL`, [userId]);
    }
    await appendPlatformEventIn(db, {
      actorAdminId: actor.adminId,
      actorLabel: actor.label,
      action: `platform:user.${status === "active" ? "activate" : "deactivate"}`,
      targetType: "user",
      targetId: userId,
      metadata: { status },
    });
  });
}

export async function revokeUserSessions(actor: PlatformActor, userId: string): Promise<number> {
  return withAdmin(async (db) => {
    const rows = await db.query<{ id: string }>(
      `UPDATE sessions SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL RETURNING id`,
      [userId],
    );
    await appendPlatformEventIn(db, {
      actorAdminId: actor.adminId,
      actorLabel: actor.label,
      action: "platform:user.revoke_sessions",
      targetType: "user",
      targetId: userId,
      metadata: { revoked: rows.length },
    });
    return rows.length;
  });
}

export interface AccessEvent {
  at: string;
  orgId: string | null;
  expiresAt: string;
  revoked: boolean;
}

/** Session issuance history for a user — honest "access history" from sessions. */
export async function userAccessHistory(userId: string, limit = 50): Promise<AccessEvent[]> {
  const capped = Math.max(1, Math.min(200, Math.floor(limit)));
  return withAdmin(async (db) => {
    const rows = await db.query<{ issued_at: Date; org_id: string | null; expires_at: Date; revoked_at: Date | null }>(
      `SELECT issued_at, org_id, expires_at, revoked_at FROM sessions
       WHERE user_id = $1 ORDER BY issued_at DESC LIMIT $2`,
      [userId, capped],
    );
    return rows.map((r) => ({
      at: r.issued_at.toISOString(),
      orgId: r.org_id,
      expiresAt: r.expires_at.toISOString(),
      revoked: r.revoked_at !== null,
    }));
  });
}

// ---------------------------------------------------------------------------
// Product modules (honest capability catalogue)
// ---------------------------------------------------------------------------
export interface PlatformModule {
  key: string;
  label: string;
  status: "available";
  description: string;
}

/**
 * The implemented product modules. This is a static catalogue of capabilities
 * that genuinely exist in the platform today — not a feature-flag system
 * (per-org entitlements are a later milestone). Marked clearly so the console
 * does not imply toggles that are not yet wired.
 */
export const PLATFORM_MODULES: PlatformModule[] = [
  { key: "command", label: "Command Centre", status: "available", description: "Unified risk, findings and remediation." },
  { key: "proof", label: "Proof", status: "available", description: "Signed security evidence." },
  { key: "engine", label: "Engine", status: "available", description: "Authorised assessment runs." },
  { key: "arena", label: "Arena", status: "available", description: "Readiness posture over time." },
  { key: "forecast", label: "Forecast", status: "available", description: "Risk projections." },
  { key: "exposure", label: "Exposure (CTEM/EASM)", status: "available", description: "External attack-surface and exposures." },
  { key: "darkwatch", label: "DarkWatch", status: "available", description: "Threat intelligence monitoring." },
  { key: "compliance", label: "Compliance", status: "available", description: "Framework adoption and control ownership." },
  { key: "trust", label: "Trust Centre", status: "available", description: "Shareable trust posture." },
  { key: "intel", label: "Threat Intel", status: "available", description: "Cited intelligence briefs." },
  { key: "integrations", label: "Integrations", status: "available", description: "Connector framework." },
  { key: "governance", label: "Governance", status: "available", description: "Data inventory, retention, erasure." },
  { key: "reporting", label: "Reporting", status: "available", description: "Enterprise reports and exports." },
];

export function listModules(): PlatformModule[] {
  return PLATFORM_MODULES;
}

// ---------------------------------------------------------------------------
// MFA (TOTP) enrolment for the platform admin
// ---------------------------------------------------------------------------
export interface MfaEnrolment {
  secret: string; // base32 — shown once, over the authenticated channel
  otpauthUri: string;
}

/** Begin MFA enrolment: generate a secret, store it (not yet enabled). */
export async function beginMfaEnrolment(actor: PlatformActor): Promise<MfaEnrolment> {
  const secret = generateTotpSecret();
  await withAdmin((db) =>
    db.query(`UPDATE platform_admins SET mfa_secret = $2 WHERE id = $1`, [actor.adminId, secret]),
  );
  return { secret, otpauthUri: otpauthUri(secret, actor.label) };
}

/** Confirm MFA: verify a code against the pending secret, then enable MFA. */
export async function confirmMfaEnrolment(actor: PlatformActor, code: string): Promise<void> {
  await withAdmin(async (db) => {
    const row = await db.maybeOne<{ mfa_secret: string | null }>(
      `SELECT mfa_secret FROM platform_admins WHERE id = $1`,
      [actor.adminId],
    );
    if (!row?.mfa_secret) throw new BootstrapError("start MFA enrolment first", 409);
    if (!verifyTotp(row.mfa_secret, code)) throw new BootstrapError("invalid authentication code", 401);
    await db.query(`UPDATE platform_admins SET mfa_enabled = true WHERE id = $1`, [actor.adminId]);
    await appendPlatformEventIn(db, {
      actorAdminId: actor.adminId,
      actorLabel: actor.label,
      action: "platform:mfa.enable",
      targetType: "platform_admin",
      targetId: actor.adminId,
    });
  });
}

export async function disableMfa(actor: PlatformActor, code: string): Promise<void> {
  await withAdmin(async (db) => {
    const row = await db.maybeOne<{ mfa_secret: string | null; mfa_enabled: boolean }>(
      `SELECT mfa_secret, mfa_enabled FROM platform_admins WHERE id = $1`,
      [actor.adminId],
    );
    if (!row?.mfa_enabled || !row.mfa_secret) throw new BootstrapError("MFA is not enabled", 409);
    if (!verifyTotp(row.mfa_secret, code)) throw new BootstrapError("invalid authentication code", 401);
    await db.query(`UPDATE platform_admins SET mfa_enabled = false, mfa_secret = NULL WHERE id = $1`, [actor.adminId]);
    await appendPlatformEventIn(db, {
      actorAdminId: actor.adminId,
      actorLabel: actor.label,
      action: "platform:mfa.disable",
      targetType: "platform_admin",
      targetId: actor.adminId,
    });
  });
}

// ---------------------------------------------------------------------------
// Account recovery (operator-assisted, no email dependency)
// ---------------------------------------------------------------------------
const RECOVERY_TTL_MS = 60 * 60 * 1000; // 1 hour

export interface RecoveryInit {
  token: string; // plaintext — shown once by the CLI
  email: string;
  expiresAt: string;
}

/**
 * Generate a one-time recovery token for the admin with this email. Operator
 * action (CLI). Stores only the hash. Does not require (and cannot be triggered
 * by) an unauthenticated web request.
 */
export async function initRecovery(email: string): Promise<RecoveryInit> {
  const normalized = email.trim().toLowerCase();
  return withAdmin(async (db) => {
    const admin = await db.maybeOne<{ id: string }>(
      `SELECT pa.id FROM platform_admins pa JOIN users u ON u.id = pa.user_id
       WHERE u.email = $1 AND pa.status = 'active'`,
      [normalized],
    );
    if (!admin) throw new BootstrapError("no active platform admin with that email", 404);
    const token = randomBytes(32).toString("base64url");
    const id = `prec_${randomBytes(12).toString("hex")}`;
    const expiresAt = new Date(Date.now() + RECOVERY_TTL_MS);
    await db.query(
      `INSERT INTO platform_recovery (id, admin_id, token_hash, expires_at) VALUES ($1,$2,$3,$4)`,
      [id, admin.id, sha256(token), expiresAt],
    );
    await appendPlatformEventIn(db, {
      actorAdminId: admin.id,
      actorLabel: normalized,
      action: "platform:recovery.init",
      outcome: "success",
    });
    return { token, email: normalized, expiresAt: expiresAt.toISOString() };
  });
}

/** Consume a recovery token: set a new password and clear MFA. Single-use. */
export async function consumeRecovery(token: string, newPassword: string): Promise<void> {
  if (newPassword.length < 12) throw new BootstrapError("new password must be at least 12 characters");
  const passwordHash = await hashPassword(newPassword);
  await withAdmin(async (db) => {
    const row = await db.maybeOne<{ id: string; admin_id: string; expires_at: Date; consumed_at: Date | null; token_hash: string }>(
      `SELECT r.id, r.admin_id, r.expires_at, r.consumed_at, r.token_hash
       FROM platform_recovery r
       WHERE r.consumed_at IS NULL AND r.expires_at > now()
       ORDER BY r.created_at DESC`,
    );
    if (!row || !safeEqualHex(row.token_hash, sha256(token))) {
      throw new BootstrapError("invalid or expired recovery token", 401);
    }
    const admin = await db.one<{ user_id: string }>(`SELECT user_id FROM platform_admins WHERE id = $1`, [row.admin_id]);
    await db.query(
      `INSERT INTO user_credentials (user_id, password_hash) VALUES ($1,$2)
       ON CONFLICT (user_id) DO UPDATE SET password_hash = EXCLUDED.password_hash`,
      [admin.user_id, passwordHash],
    );
    await db.query(`UPDATE platform_admins SET mfa_enabled = false, mfa_secret = NULL WHERE id = $1`, [row.admin_id]);
    await db.query(`UPDATE platform_recovery SET consumed_at = now() WHERE id = $1`, [row.id]);
    // Revoke any live platform sessions for safety.
    await db.query(`UPDATE platform_sessions SET revoked_at = now() WHERE admin_id = $1 AND revoked_at IS NULL`, [row.admin_id]);
    await appendPlatformEventIn(db, {
      actorAdminId: row.admin_id,
      actorLabel: "recovery",
      action: "platform:recovery.consume",
      targetType: "platform_admin",
      targetId: row.admin_id,
      outcome: "success",
    });
  });
}
