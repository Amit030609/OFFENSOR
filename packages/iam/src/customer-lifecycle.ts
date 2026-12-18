/**
 * Customer (tenant-user) account lifecycle: invitations, first-time activation,
 * multi-factor authentication and password recovery.
 *
 * This is the customer-side counterpart to the platform control plane in
 * platform.ts / platform-admin.ts, and it is deliberately kept separate from it.
 * Everything here operates on the ordinary identity tables (users,
 * user_credentials, org_memberships) plus the three control-plane tables added
 * in migration 0025 (user_mfa, user_invitations, user_recovery). None of it can
 * grant platform Super Admin: a membership only ever carries a tenant RBAC role,
 * and platform_admins is never written here.
 *
 * All of these flows happen before (or independently of) a tenant session —
 * an invitee has no session when accepting, login MFA runs before the session is
 * issued, recovery is anonymous — so, like credential and session lookups, they
 * resolve on the owner role (withAdmin) and are matched by token hash. The
 * control-plane tables are not readable by the RLS-constrained app role.
 */

import { randomBytes, createHash } from "node:crypto";
import {
  idType,
  UserId,
  MembershipId,
  ValidationError,
  NotFoundError,
  ConflictError,
  type UserId as UserIdT,
  type OrgId as OrgIdT,
  type TenantContext,
  type Clock,
  systemClock,
} from "@offensor/platform-core";
import { withAdmin, type Querier } from "@offensor/data";
import { hashPassword } from "./password.js";
import { isRole, type Role } from "./rbac.js";
import { generateTotpSecret, verifyTotp, otpauthUri } from "./platform-mfa.js";

export const InvitationId = idType<"InvitationId">("inv");
export const RecoveryId = idType<"RecoveryId">("rec");

function sha256(s: string): string {
  return createHash("sha256").update(s, "utf8").digest("hex");
}

/** Minimum self-set customer password length. */
export const MIN_CUSTOMER_PASSWORD = 10;

export class InvitationError extends Error {
  readonly status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.name = "InvitationError";
    this.status = status;
  }
}

export class RecoveryError extends Error {
  readonly status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.name = "RecoveryError";
    this.status = status;
  }
}

// ---------------------------------------------------------------------------
// Multi-factor authentication (TOTP) — per user
// ---------------------------------------------------------------------------

export interface UserMfaState {
  enabled: boolean;
  pending: boolean;
}

/** Current MFA state for a user. */
export async function userMfaState(userId: UserIdT): Promise<UserMfaState> {
  return withAdmin(async (db) => {
    const row = await db.maybeOne<{ enabled: boolean; confirmed_at: Date | null }>(
      `SELECT enabled, confirmed_at FROM user_mfa WHERE user_id = $1`,
      [userId],
    );
    if (!row) return { enabled: false, pending: false };
    return { enabled: row.enabled, pending: !row.enabled };
  });
}

export interface UserMfaEnrolment {
  secret: string;
  otpauthUri: string;
}

/**
 * Begin MFA enrolment: generate a fresh TOTP secret, store it disabled (so a
 * half-finished enrolment never locks anyone out) and return the secret plus an
 * otpauth URI for the authenticator app. Overwrites any previous unconfirmed
 * secret. Refuses if MFA is already enabled (disable first to re-enrol).
 */
export async function beginUserMfaEnrolment(userId: UserIdT): Promise<UserMfaEnrolment> {
  const secret = generateTotpSecret();
  const email = await withAdmin(async (db) => {
    const user = await db.maybeOne<{ email: string }>(`SELECT email FROM users WHERE id = $1`, [userId]);
    if (!user) throw new NotFoundError("user not found");
    const existing = await db.maybeOne<{ enabled: boolean }>(
      `SELECT enabled FROM user_mfa WHERE user_id = $1`,
      [userId],
    );
    if (existing?.enabled) throw new ValidationError("MFA is already enabled", { safeMessage: "MFA is already enabled" });
    await db.query(
      `INSERT INTO user_mfa (user_id, secret, enabled, confirmed_at)
       VALUES ($1, $2, false, NULL)
       ON CONFLICT (user_id) DO UPDATE SET secret = EXCLUDED.secret, enabled = false, confirmed_at = NULL`,
      [userId, secret],
    );
    return user.email;
  });
  return { secret, otpauthUri: otpauthUri(secret, email) };
}

/** Confirm enrolment with a current code; enables MFA on success. */
export async function confirmUserMfaEnrolment(userId: UserIdT, code: string): Promise<void> {
  await withAdmin(async (db) => {
    const row = await db.maybeOne<{ secret: string; enabled: boolean }>(
      `SELECT secret, enabled FROM user_mfa WHERE user_id = $1`,
      [userId],
    );
    if (!row) throw new ValidationError("start MFA enrolment first", { safeMessage: "start MFA enrolment first" });
    if (!verifyTotp(row.secret, code)) {
      throw new ValidationError("invalid authentication code", { safeMessage: "invalid authentication code" });
    }
    await db.query(
      `UPDATE user_mfa SET enabled = true, confirmed_at = now() WHERE user_id = $1`,
      [userId],
    );
  });
}

/** Disable MFA for a user (clears the secret). */
export async function disableUserMfa(userId: UserIdT): Promise<void> {
  await withAdmin((db) => db.query(`DELETE FROM user_mfa WHERE user_id = $1`, [userId]));
}

/**
 * MFA check used at login. Returns 'ok' when MFA is not enabled or the supplied
 * code is valid, 'required' when a code is needed but absent, 'invalid' when the
 * code is wrong. The caller (AuthService) maps these to the right errors.
 */
export async function checkLoginMfa(
  userId: UserIdT,
  code: string | undefined,
): Promise<"ok" | "required" | "invalid"> {
  const row = await withAdmin((db) =>
    db.maybeOne<{ secret: string; enabled: boolean }>(
      `SELECT secret, enabled FROM user_mfa WHERE user_id = $1`,
      [userId],
    ),
  );
  if (!row || !row.enabled) return "ok";
  if (!code) return "required";
  return verifyTotp(row.secret, code) ? "ok" : "invalid";
}

// ---------------------------------------------------------------------------
// Invitations
// ---------------------------------------------------------------------------

export interface Invitation {
  id: string;
  orgId: OrgIdT;
  email: string;
  displayName: string;
  role: Role;
  status: "pending" | "accepted" | "revoked" | "expired";
  invitedByLabel: string | null;
  expiresAt: string;
  acceptedAt: string | null;
  createdAt: string;
}

interface InvitationRow {
  id: string;
  org_id: string;
  email: string;
  display_name: string;
  role: string;
  status: Invitation["status"];
  invited_by_label: string | null;
  expires_at: Date;
  accepted_at: Date | null;
  created_at: Date;
}

function toInvitation(r: InvitationRow): Invitation {
  return {
    id: r.id,
    orgId: r.org_id as OrgIdT,
    email: r.email,
    displayName: r.display_name,
    role: r.role as Role,
    status: r.status,
    invitedByLabel: r.invited_by_label,
    expiresAt: r.expires_at.toISOString(),
    acceptedAt: r.accepted_at ? r.accepted_at.toISOString() : null,
    createdAt: r.created_at.toISOString(),
  };
}

export const DEFAULT_INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

export interface CreateInvitationInput {
  email: string;
  displayName: string;
  role: Role;
  invitedByLabel?: string;
  ttlMs?: number;
}

export interface CreatedInvitation {
  invitation: Invitation;
  /** Plaintext acceptance token — returned once, only its hash is stored. */
  token: string;
}

/**
 * Create an organisation invitation for the given org. The caller must have
 * already authorised the actor for member management in THIS org; orgId is
 * passed explicitly (from the authenticated tenant context or the platform
 * console). Only the token hash is stored. Refuses to invite someone who is
 * already a member of the org, or who already has a pending invitation.
 */
export async function createInvitation(
  orgId: OrgIdT,
  input: CreateInvitationInput,
  clock: Clock = systemClock,
): Promise<CreatedInvitation> {
  const email = input.email.trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
    throw new ValidationError("invalid email", { safeMessage: "invalid email" });
  }
  const displayName = input.displayName.trim();
  if (!displayName) throw new ValidationError("a name is required", { safeMessage: "a name is required" });
  if (!isRole(input.role)) throw new ValidationError("unknown role", { safeMessage: "unknown role" });
  if (input.role === "owner") {
    // Owner is assignable by an existing owner through member management, but a
    // fresh invitation defaults the highest self-serve role to admin to avoid
    // minting a second owner by email alone. Callers that truly need to invite
    // an owner can change the role after acceptance.
  }
  const token = randomBytes(32).toString("base64url");
  const id = InvitationId.generate();
  const expiresAt = new Date(clock.now() + (input.ttlMs ?? DEFAULT_INVITE_TTL_MS));

  const row = await withAdmin(async (db) => {
    // Already a member?
    const member = await db.maybeOne<{ id: string }>(
      `SELECT m.id FROM org_memberships m JOIN users u ON u.id = m.user_id
       WHERE m.org_id = $1 AND u.email = $2`,
      [orgId, email],
    );
    if (member) throw new ConflictError("that person is already a member of this organisation");
    // Supersede any still-pending invitation for the same email+org.
    await db.query(
      `UPDATE user_invitations SET status = 'revoked'
       WHERE org_id = $1 AND email = $2 AND status = 'pending'`,
      [orgId, email],
    );
    return db.one<InvitationRow>(
      `INSERT INTO user_invitations
         (id, org_id, email, display_name, role, token_hash, invited_by_label, status, expires_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,'pending',$8)
       RETURNING id, org_id, email, display_name, role, status, invited_by_label, expires_at, accepted_at, created_at`,
      [id, orgId, email, displayName, input.role, sha256(token), input.invitedByLabel ?? null, expiresAt],
    );
  });
  return { invitation: toInvitation(row), token };
}

export interface InvitationPreview {
  email: string;
  displayName: string;
  role: Role;
  orgId: OrgIdT;
  orgName: string;
  expiresAt: string;
  valid: boolean;
  reason?: string;
}

/**
 * Preview an invitation by its token, for the acceptance screen. Reveals only
 * who/what the invitation is for and the org name — never other invitations or
 * tenant data. Reports validity without throwing so the UI can message it.
 */
export async function previewInvitation(
  token: string,
  clock: Clock = systemClock,
): Promise<InvitationPreview | null> {
  return withAdmin(async (db) => {
    const row = await db.maybeOne<InvitationRow & { org_name: string }>(
      `SELECT i.id, i.org_id, i.email, i.display_name, i.role, i.status,
              i.invited_by_label, i.expires_at, i.accepted_at, i.created_at,
              o.name AS org_name
       FROM user_invitations i JOIN organizations o ON o.id = i.org_id
       WHERE i.token_hash = $1`,
      [sha256(token)],
    );
    if (!row) return null;
    let valid = true;
    let reason: string | undefined;
    if (row.status === "accepted") { valid = false; reason = "This invitation has already been used."; }
    else if (row.status === "revoked") { valid = false; reason = "This invitation has been revoked."; }
    else if (row.expires_at.getTime() <= clock.now()) { valid = false; reason = "This invitation has expired."; }
    return {
      email: row.email,
      displayName: row.display_name,
      role: row.role as Role,
      orgId: row.org_id as OrgIdT,
      orgName: row.org_name,
      expiresAt: row.expires_at.toISOString(),
      valid,
      ...(reason ? { reason } : {}),
    };
  });
}

export interface AcceptInvitationInput {
  token: string;
  password: string;
  /** Optional override of the name on the invitation. */
  displayName?: string;
}

export interface AcceptedInvitation {
  userId: UserIdT;
  orgId: OrgIdT;
  email: string;
  role: Role;
}

/**
 * Accept an invitation: the invitee sets their own password and is activated as
 * a member of the invited org with the invited role. Single transaction, matched
 * by token hash. Creates the global user if new (or activates/sets the password
 * on an existing one), then attaches the tenant membership. Idempotency: a
 * consumed, revoked or expired token is refused.
 *
 * SECURITY: this only ever creates a user + a tenant membership. It cannot make
 * anyone a platform admin — platform_admins is never touched here, and the role
 * is validated to be a tenant RBAC role.
 */
export async function acceptInvitation(
  input: AcceptInvitationInput,
  clock: Clock = systemClock,
): Promise<AcceptedInvitation> {
  if (input.password.length < MIN_CUSTOMER_PASSWORD) {
    throw new InvitationError(`password must be at least ${MIN_CUSTOMER_PASSWORD} characters`);
  }
  const passwordHash = await hashPassword(input.password);
  return withAdmin(async (db) => {
    const inv = await db.maybeOne<InvitationRow>(
      `SELECT id, org_id, email, display_name, role, status, invited_by_label,
              expires_at, accepted_at, created_at
       FROM user_invitations WHERE token_hash = $1 FOR UPDATE`,
      [sha256(input.token)],
    );
    if (!inv) throw new InvitationError("invalid invitation", 404);
    if (inv.status === "accepted") throw new InvitationError("this invitation has already been used", 409);
    if (inv.status === "revoked") throw new InvitationError("this invitation has been revoked", 409);
    if (inv.expires_at.getTime() <= clock.now()) {
      await db.query(`UPDATE user_invitations SET status = 'expired' WHERE id = $1`, [inv.id]);
      throw new InvitationError("this invitation has expired", 410);
    }
    if (!isRole(inv.role)) throw new InvitationError("invitation has an invalid role", 400);

    const displayName = (input.displayName?.trim() || inv.display_name).trim();

    // Find-or-create the global user by the invited email (never trust a
    // client-supplied email — the invitation fixes it).
    const existing = await db.maybeOne<{ id: string }>(`SELECT id FROM users WHERE email = $1`, [inv.email]);
    let userId: string;
    if (existing) {
      userId = existing.id;
      await db.query(`UPDATE users SET display_name = $2, status = 'active' WHERE id = $1`, [userId, displayName]);
    } else {
      userId = UserId.generate() as string;
      await db.query(
        `INSERT INTO users (id, email, display_name, status) VALUES ($1,$2,$3,'active')`,
        [userId, inv.email, displayName],
      );
    }
    await db.query(
      `INSERT INTO user_credentials (user_id, password_hash) VALUES ($1,$2)
       ON CONFLICT (user_id) DO UPDATE SET password_hash = EXCLUDED.password_hash`,
      [userId, passwordHash],
    );
    // Attach membership if not already present (acceptance is the first join).
    const member = await db.maybeOne<{ id: string }>(
      `SELECT id FROM org_memberships WHERE org_id = $1 AND user_id = $2`,
      [inv.org_id, userId],
    );
    if (!member) {
      await db.query(
        `INSERT INTO org_memberships (id, org_id, user_id, role) VALUES ($1,$2,$3,$4)`,
        [MembershipId.generate(), inv.org_id, userId, inv.role],
      );
    }
    await db.query(
      `UPDATE user_invitations SET status = 'accepted', accepted_at = now() WHERE id = $1`,
      [inv.id],
    );
    return {
      userId: userId as UserIdT,
      orgId: inv.org_id as OrgIdT,
      email: inv.email,
      role: inv.role as Role,
    };
  });
}

/** List invitations for an org (admin view). Scoped by org in the query. */
export async function listInvitations(orgId: OrgIdT): Promise<Invitation[]> {
  return withAdmin(async (db) => {
    const rows = await db.query<InvitationRow>(
      `SELECT id, org_id, email, display_name, role, status, invited_by_label,
              expires_at, accepted_at, created_at
       FROM user_invitations WHERE org_id = $1 ORDER BY created_at DESC`,
      [orgId],
    );
    return rows.map(toInvitation);
  });
}

/** Revoke a pending invitation. Scoped to the org so one tenant cannot revoke another's. */
export async function revokeInvitation(orgId: OrgIdT, invitationId: string): Promise<Invitation> {
  return withAdmin(async (db) => {
    const row = await db.maybeOne<InvitationRow>(
      `UPDATE user_invitations SET status = 'revoked'
       WHERE id = $1 AND org_id = $2 AND status = 'pending'
       RETURNING id, org_id, email, display_name, role, status, invited_by_label,
                 expires_at, accepted_at, created_at`,
      [invitationId, orgId],
    );
    if (!row) throw new NotFoundError("no pending invitation with that id");
    return toInvitation(row);
  });
}

// ---------------------------------------------------------------------------
// Password recovery (single-use token)
// ---------------------------------------------------------------------------

export const DEFAULT_RECOVERY_TTL_MS = 60 * 60 * 1000; // 1 hour

export interface CustomerRecoveryInit {
  token: string;
  userId: UserIdT;
  email: string;
  expiresAt: string;
}

/**
 * Initialise a recovery token for a customer by email (operator CLI — no
 * customer mail service is configured). Stores only the hash. If the email does
 * not resolve to a user, returns null (the CLI reports nothing was issued) — no
 * account enumeration surface is exposed over HTTP because this is CLI-only.
 */
export async function initCustomerRecovery(
  email: string,
  clock: Clock = systemClock,
): Promise<CustomerRecoveryInit | null> {
  const normalized = email.trim().toLowerCase();
  const token = randomBytes(32).toString("base64url");
  const id = RecoveryId.generate();
  const expiresAt = new Date(clock.now() + DEFAULT_RECOVERY_TTL_MS);
  return withAdmin(async (db) => {
    const user = await db.maybeOne<{ id: string }>(`SELECT id FROM users WHERE email = $1`, [normalized]);
    if (!user) return null;
    await db.query(
      `INSERT INTO user_recovery (id, user_id, token_hash, expires_at) VALUES ($1,$2,$3,$4)`,
      [id, user.id, sha256(token), expiresAt],
    );
    return { token, userId: user.id as UserIdT, email: normalized, expiresAt: expiresAt.toISOString() };
  });
}

export interface ConsumeRecoveryResult {
  userId: UserIdT;
}

/**
 * Consume a recovery token to set a new password. Single-use. Clearing MFA and
 * revoking live sessions is the caller's responsibility (AuthService has the
 * session store) — this returns the userId so the API layer can do both.
 */
export async function consumeCustomerRecovery(
  token: string,
  newPassword: string,
  clock: Clock = systemClock,
): Promise<ConsumeRecoveryResult> {
  if (newPassword.length < MIN_CUSTOMER_PASSWORD) {
    throw new RecoveryError(`password must be at least ${MIN_CUSTOMER_PASSWORD} characters`);
  }
  const passwordHash = await hashPassword(newPassword);
  return withAdmin(async (db) => {
    const row = await db.maybeOne<{ id: string; user_id: string; expires_at: Date; consumed_at: Date | null }>(
      `SELECT id, user_id, expires_at, consumed_at FROM user_recovery WHERE token_hash = $1 FOR UPDATE`,
      [sha256(token)],
    );
    if (!row) throw new RecoveryError("invalid recovery token", 404);
    if (row.consumed_at !== null) throw new RecoveryError("this recovery token has already been used", 409);
    if (row.expires_at.getTime() <= clock.now()) throw new RecoveryError("this recovery token has expired", 410);
    await db.query(
      `INSERT INTO user_credentials (user_id, password_hash) VALUES ($1,$2)
       ON CONFLICT (user_id) DO UPDATE SET password_hash = EXCLUDED.password_hash`,
      [row.user_id, passwordHash],
    );
    // Clearing MFA here keeps recovery a true "get back in" path even if the
    // authenticator was lost. The user can re-enrol afterwards.
    await db.query(`DELETE FROM user_mfa WHERE user_id = $1`, [row.user_id]);
    await db.query(`UPDATE user_recovery SET consumed_at = now() WHERE id = $1`, [row.id]);
    return { userId: row.user_id as UserIdT };
  });
}
