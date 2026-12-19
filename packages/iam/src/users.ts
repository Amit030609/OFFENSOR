/**
 * User identity and organisation membership.
 *
 * Registering a user and attaching credentials are control-plane operations
 * (owner role) — a user exists globally, independent of any tenant. Membership
 * management is tenant-scoped (withTenant): it reads/writes org_memberships
 * under RLS, so an admin can only ever manage members of their own org.
 */

import {
  UserId,
  MembershipId,
  type UserId as UserIdT,
  type OrgId as OrgIdT,
  type TenantContext,
  ConflictError,
  NotFoundError,
  ValidationError,
} from "@offensor/platform-core";
import { withAdmin, withTenant } from "@offensor/data";
import { hashPassword } from "./password.js";
import { isRole, type Role } from "./rbac.js";

export interface User {
  id: UserIdT;
  email: string;
  displayName: string;
  status: "active" | "disabled";
}

interface UserRow {
  id: string;
  email: string;
  display_name: string;
  status: "active" | "disabled";
}

function toUser(r: UserRow): User {
  return { id: r.id as UserIdT, email: r.email, displayName: r.display_name, status: r.status };
}

export interface RegisterUserInput {
  email: string;
  displayName: string;
  password: string;
}

/** Create a global user identity with password credentials (control plane). */
export async function registerUser(input: RegisterUserInput): Promise<User> {
  const email = input.email.trim().toLowerCase();
  const passwordHash = await hashPassword(input.password);
  const id = UserId.generate();
  return withAdmin(async (db) => {
    const existing = await db.maybeOne<{ id: string }>(
      `SELECT id FROM users WHERE email = $1`,
      [email],
    );
    if (existing) throw new ConflictError(`a user with email ${email} already exists`);
    const row = await db.one<UserRow>(
      `INSERT INTO users (id, email, display_name) VALUES ($1, $2, $3)
       RETURNING id, email, display_name, status`,
      [id, email, input.displayName],
    );
    await db.query(`INSERT INTO user_credentials (user_id, password_hash) VALUES ($1, $2)`, [
      id,
      passwordHash,
    ]);
    return toUser(row);
  });
}

export interface Membership {
  id: string;
  orgId: OrgIdT;
  userId: UserIdT;
  role: Role;
}

/** Add (or fail if present) a user to the current org with a role. Tenant scoped. */
export async function addMembership(
  ctx: TenantContext,
  userId: UserIdT,
  role: Role,
): Promise<Membership> {
  if (!isRole(role)) throw new ConflictError(`unknown role: ${role}`);
  const id = MembershipId.generate();
  return withTenant(ctx, async (db) => {
    const row = await db.one<{ id: string; org_id: string; user_id: string; role: string }>(
      `INSERT INTO org_memberships (id, org_id, user_id, role) VALUES ($1, $2, $3, $4)
       RETURNING id, org_id, user_id, role`,
      [id, ctx.orgId, userId, role],
    );
    return { id: row.id, orgId: row.org_id as OrgIdT, userId: row.user_id as UserIdT, role: row.role as Role };
  });
}

export interface Member extends User {
  role: Role;
}

/** List members of the current org (RLS restricts to this tenant). */
export async function listMembers(ctx: TenantContext): Promise<Member[]> {
  return withTenant(ctx, async (db) => {
    const rows = await db.query<UserRow & { role: string }>(
      `SELECT u.id, u.email, u.display_name, u.status, m.role
       FROM org_memberships m
       JOIN users u ON u.id = m.user_id
       ORDER BY u.email`,
    );
    return rows.map((r) => ({ ...toUser(r), role: r.role as Role }));
  });
}

/**
 * Change a member's role within the current org. Tenant-scoped (RLS). Refuses
 * to demote the last remaining owner, so an org can never be left ownerless.
 */
export async function updateMemberRole(
  ctx: TenantContext,
  userId: UserIdT,
  role: Role,
): Promise<Member> {
  if (!isRole(role)) throw new ValidationError(`unknown role: ${role}`, { safeMessage: "unknown role" });
  return withTenant(ctx, async (db) => {
    const current = await db.maybeOne<{ role: string }>(
      `SELECT role FROM org_memberships WHERE user_id = $1`,
      [userId],
    );
    if (!current) throw new NotFoundError("member not found");
    if (current.role === "owner" && role !== "owner") {
      const owners = await db.query<{ n: string }>(`SELECT count(*)::text AS n FROM org_memberships WHERE role = 'owner'`);
      if (Number(owners[0]!.n) <= 1) throw new ConflictError("cannot demote the last remaining owner");
    }
    await db.query(`UPDATE org_memberships SET role = $2 WHERE user_id = $1`, [userId, role]);
    const row = await db.one<UserRow & { role: string }>(
      `SELECT u.id, u.email, u.display_name, u.status, m.role
       FROM org_memberships m JOIN users u ON u.id = m.user_id
       WHERE m.user_id = $1`,
      [userId],
    );
    return { ...toUser(row), role: row.role as Role };
  });
}

/**
 * Remove a member from the current org. Tenant-scoped (RLS) — only affects this
 * org's membership, never the global user identity. Refuses to remove the last
 * remaining owner.
 */
export async function removeMember(ctx: TenantContext, userId: UserIdT): Promise<void> {
  await withTenant(ctx, async (db) => {
    const current = await db.maybeOne<{ role: string }>(
      `SELECT role FROM org_memberships WHERE user_id = $1`,
      [userId],
    );
    if (!current) throw new NotFoundError("member not found");
    if (current.role === "owner") {
      const owners = await db.query<{ n: string }>(`SELECT count(*)::text AS n FROM org_memberships WHERE role = 'owner'`);
      if (Number(owners[0]!.n) <= 1) throw new ConflictError("cannot remove the last remaining owner");
    }
    await db.query(`DELETE FROM org_memberships WHERE user_id = $1`, [userId]);
  });
}

export interface InviteMemberInput {
  email: string;
  displayName: string;
  role: Role;
  /**
   * Initial password set by the admin. Email-based invitations with a
   * self-service set-password link are not yet built (no mail delivery
   * infrastructure); until then an admin provisions an initial password that
   * the member uses to sign in. Documented as a gap, not hidden.
   */
  initialPassword: string;
}

/**
 * Provision a member of the current org: find or create the global user
 * identity, then attach a tenant-scoped membership. Tenant-scoped for the
 * membership (RLS); the global user upsert is control-plane. Fails if the user
 * is already a member of this org.
 */
export async function inviteMember(ctx: TenantContext, input: InviteMemberInput): Promise<Member> {
  if (!isRole(input.role)) throw new ValidationError(`unknown role: ${input.role}`, { safeMessage: "unknown role" });
  const email = input.email.trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
    throw new ValidationError("invalid email", { safeMessage: "invalid email" });
  }
  // Find-or-create the global user (control plane).
  let user = await findUserByEmail(email);
  if (!user) {
    user = await registerUser({ email, displayName: input.displayName, password: input.initialPassword });
  }
  // Guard against double membership before the unique constraint fires, for a
  // clean error.
  const existing = await roleForUserInOrg(user.id, ctx.orgId);
  if (existing) throw new ConflictError("user is already a member of this organization");
  await addMembership(ctx, user.id, input.role);
  return { ...user, role: input.role };
}

/** Look up a global user by email (control plane), or null. */
export async function findUserByEmail(email: string): Promise<User | null> {
  const normalized = email.trim().toLowerCase();
  return withAdmin(async (db) => {
    const row = await db.maybeOne<UserRow>(
      `SELECT id, email, display_name, status FROM users WHERE email = $1`,
      [normalized],
    );
    return row ? toUser(row) : null;
  });
}

/** Look up a user by id (control plane). Used for security notifications. */
export async function findUserById(userId: UserIdT): Promise<User | null> {
  return withAdmin(async (db) => {
    const row = await db.maybeOne<UserRow>(
      `SELECT id, email, display_name, status FROM users WHERE id = $1`,
      [userId],
    );
    return row ? toUser(row) : null;
  });
}

/** The role a user holds in a specific org, or null. Control plane (per-request authz). */
export async function roleForUserInOrg(userId: UserIdT, orgId: OrgIdT): Promise<Role | null> {
  return withAdmin(async (db) => {
    const row = await db.maybeOne<{ role: string }>(
      `SELECT role FROM org_memberships WHERE user_id = $1 AND org_id = $2`,
      [userId, orgId],
    );
    return row ? (row.role as Role) : null;
  });
}

/** Roles a user holds across all orgs (control plane; used during login). */
export async function membershipsForUser(
  userId: UserIdT,
): Promise<Array<{ orgId: OrgIdT; role: Role }>> {
  return withAdmin(async (db) => {
    const rows = await db.query<{ org_id: string; role: string }>(
      `SELECT org_id, role FROM org_memberships WHERE user_id = $1 ORDER BY created_at`,
      [userId],
    );
    return rows.map((r) => ({ orgId: r.org_id as OrgIdT, role: r.role as Role }));
  });
}
