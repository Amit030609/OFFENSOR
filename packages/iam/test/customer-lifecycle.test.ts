/**
 * Integration tests for the CUSTOMER account lifecycle (OPS-3a): invitation
 * creation / preview / acceptance, per-user MFA with login enforcement, and
 * single-use password recovery — against a real database.
 *
 * Security focus: single-use + expiry on every token, MFA enforced at login,
 * recovery invalidation, tenant scoping of invitations, and the non-negotiable
 * property that NONE of this can create a platform Super Admin.
 */
import { describe, it, expect, beforeEach, afterAll } from "vitest";
import { withAdmin, closeAllPools, createOrganization } from "@offensor/data";
import type { OrgId } from "@offensor/platform-core";
import { TokenService, generateTokenKeys } from "../src/tokens.js";
import { SessionService } from "../src/sessions.js";
import { AuthService } from "../src/auth.js";
import { MfaRequiredError } from "../src/platform.js";
import { InvalidCredentialsError } from "@offensor/platform-core";
import { totpAt } from "../src/platform-mfa.js";
import {
  createInvitation,
  previewInvitation,
  acceptInvitation,
  listInvitations,
  revokeInvitation,
  beginUserMfaEnrolment,
  confirmUserMfaEnrolment,
  disableUserMfa,
  userMfaState,
  initCustomerRecovery,
  consumeCustomerRecovery,
  InvitationError,
  RecoveryError,
} from "../src/customer-lifecycle.js";

async function resetDb(): Promise<void> {
  await withAdmin((db) =>
    db.query(
      `TRUNCATE users, user_credentials, org_memberships, sessions, organizations,
               user_mfa, user_invitations, user_recovery,
               platform_admins, platform_sessions, platform_admin_events,
               platform_bootstrap, platform_recovery RESTART IDENTITY CASCADE`,
    ),
  );
}
async function rejection(p: Promise<unknown>): Promise<any> {
  try { await p; } catch (e) { return e; }
  throw new Error("expected rejection");
}
async function userIdByEmail(email: string): Promise<string | null> {
  return withAdmin(async (db) => {
    const r = await db.maybeOne<{ id: string }>(`SELECT id FROM users WHERE email = $1`, [email.toLowerCase()]);
    return r ? r.id : null;
  });
}
async function platformAdminCount(): Promise<number> {
  return withAdmin(async (db) => {
    const r = await db.one<{ n: string }>(`SELECT count(*)::text AS n FROM platform_admins`);
    return Number(r.n);
  });
}

const keys = generateTokenKeys();
const tokens = new TokenService(keys);
const sessions = new SessionService(tokens);
const auth = new AuthService(sessions);

let orgId: OrgId;

beforeEach(async () => {
  await resetDb();
  const org = await createOrganization({ name: "Acme Security", slug: "acme-security" });
  orgId = org.id as OrgId;
});
afterAll(async () => {
  await closeAllPools();
});

describe("invitations", () => {
  it("creates, previews and accepts an invitation, provisioning a member", async () => {
    const { invitation, token } = await createInvitation(orgId, {
      email: "Dana@Acme.test",
      displayName: "Dana Admin",
      role: "admin",
      invitedByLabel: "owner@acme.test",
    });
    expect(invitation.status).toBe("pending");
    expect(invitation.email).toBe("dana@acme.test"); // normalised

    const preview = await previewInvitation(token);
    expect(preview?.valid).toBe(true);
    expect(preview?.orgName).toBe("Acme Security");
    expect(preview?.role).toBe("admin");

    const accepted = await acceptInvitation({ token, password: "dana-strong-pass" });
    expect(accepted.email).toBe("dana@acme.test");
    expect(accepted.orgId).toBe(orgId);
    expect(accepted.role).toBe("admin");

    // The user can now log in with the password THEY set.
    const login = await auth.login({ email: "dana@acme.test", password: "dana-strong-pass" });
    expect(login.kind).toBe("authenticated");

    // And the invitation is now single-use spent.
    const second = await rejection(acceptInvitation({ token, password: "dana-strong-pass" }));
    expect(second).toBeInstanceOf(InvitationError);
    expect(second.status).toBe(409);
  });

  it("rejects a weak self-set password", async () => {
    const { token } = await createInvitation(orgId, { email: "a@acme.test", displayName: "A", role: "viewer" });
    const e = await rejection(acceptInvitation({ token, password: "short" }));
    expect(e).toBeInstanceOf(InvitationError);
  });

  it("refuses an expired invitation and marks it expired", async () => {
    const { token } = await createInvitation(orgId, { email: "b@acme.test", displayName: "B", role: "viewer", ttlMs: -1 });
    const preview = await previewInvitation(token);
    expect(preview?.valid).toBe(false);
    const e = await rejection(acceptInvitation({ token, password: "a-strong-pass" }));
    expect(e).toBeInstanceOf(InvitationError);
    expect(e.status).toBe(410);
  });

  it("refuses to invite someone who is already a member", async () => {
    const { token } = await createInvitation(orgId, { email: "c@acme.test", displayName: "C", role: "admin" });
    await acceptInvitation({ token, password: "a-strong-pass" });
    const e = await rejection(createInvitation(orgId, { email: "c@acme.test", displayName: "C", role: "viewer" }));
    expect(String(e)).toMatch(/already a member/i);
  });

  it("revokes a pending invitation so it can no longer be accepted", async () => {
    const { invitation, token } = await createInvitation(orgId, { email: "d@acme.test", displayName: "D", role: "viewer" });
    await revokeInvitation(orgId, invitation.id);
    const e = await rejection(acceptInvitation({ token, password: "a-strong-pass" }));
    expect(e).toBeInstanceOf(InvitationError);
    const list = await listInvitations(orgId);
    expect(list.find((i) => i.id === invitation.id)?.status).toBe("revoked");
  });

  it("scopes revocation to the owning org (one tenant cannot revoke another's)", async () => {
    const other = await createOrganization({ name: "Other Co", slug: "other-co" });
    const { invitation } = await createInvitation(orgId, { email: "e@acme.test", displayName: "E", role: "viewer" });
    const e = await rejection(revokeInvitation(other.id as OrgId, invitation.id));
    expect(String(e)).toMatch(/no pending invitation/i);
    // still pending under the real owner
    const list = await listInvitations(orgId);
    expect(list[0]?.status).toBe("pending");
  });

  it("SECURITY: accepting an invitation never creates a platform admin", async () => {
    expect(await platformAdminCount()).toBe(0);
    const { token } = await createInvitation(orgId, { email: "f@acme.test", displayName: "F", role: "admin" });
    await acceptInvitation({ token, password: "a-strong-pass" });
    expect(await platformAdminCount()).toBe(0);
  });
});

describe("per-user MFA with login enforcement", () => {
  async function provisionUser(email: string, password: string): Promise<string> {
    const { token } = await createInvitation(orgId, { email, displayName: "User", role: "admin" });
    await acceptInvitation({ token, password });
    return (await userIdByEmail(email))!;
  }

  it("enrols, enforces at login, and can be disabled", async () => {
    const userId = await provisionUser("mfa@acme.test", "a-strong-pass");

    const enrol = await beginUserMfaEnrolment(userId as never);
    expect(enrol.secret).toBeTruthy();
    expect(enrol.otpauthUri).toMatch(/^otpauth:\/\/totp\//);
    // Not enabled until confirmed.
    expect((await userMfaState(userId as never)).enabled).toBe(false);

    await confirmUserMfaEnrolment(userId as never, totpAt(enrol.secret));
    expect((await userMfaState(userId as never)).enabled).toBe(true);

    // Login without a code is refused with MfaRequiredError (password was right).
    const need = await rejection(auth.login({ email: "mfa@acme.test", password: "a-strong-pass" }));
    expect(need).toBeInstanceOf(MfaRequiredError);

    // A wrong code is an InvalidCredentialsError (uniform).
    const bad = await rejection(auth.login({ email: "mfa@acme.test", password: "a-strong-pass", mfaCode: "000000" }));
    expect(bad).toBeInstanceOf(InvalidCredentialsError);

    // A correct code authenticates.
    const ok = await auth.login({ email: "mfa@acme.test", password: "a-strong-pass", mfaCode: totpAt(enrol.secret) });
    expect(ok.kind).toBe("authenticated");

    // Disable removes enforcement.
    await disableUserMfa(userId as never);
    expect((await userMfaState(userId as never)).enabled).toBe(false);
    const after = await auth.login({ email: "mfa@acme.test", password: "a-strong-pass" });
    expect(after.kind).toBe("authenticated");
  });

  it("confirming with a wrong code does not enable MFA", async () => {
    const userId = await provisionUser("mfa2@acme.test", "a-strong-pass");
    await beginUserMfaEnrolment(userId as never);
    const e = await rejection(confirmUserMfaEnrolment(userId as never, "000000"));
    expect(String(e)).toMatch(/invalid authentication code/i);
    expect((await userMfaState(userId as never)).enabled).toBe(false);
  });
});

describe("password recovery (single-use)", () => {
  async function provisionUser(email: string, password: string): Promise<string> {
    const { token } = await createInvitation(orgId, { email, displayName: "User", role: "admin" });
    await acceptInvitation({ token, password });
    return (await userIdByEmail(email))!;
  }

  it("resets the password, clears MFA and cannot be reused", async () => {
    const userId = await provisionUser("rec@acme.test", "old-strong-pass");
    const enrol = await beginUserMfaEnrolment(userId as never);
    await confirmUserMfaEnrolment(userId as never, totpAt(enrol.secret));
    expect((await userMfaState(userId as never)).enabled).toBe(true);

    const init = await initCustomerRecovery("rec@acme.test");
    expect(init).not.toBeNull();

    await consumeCustomerRecovery(init!.token, "new-strong-pass");

    // MFA cleared, new password works, old password does not.
    expect((await userMfaState(userId as never)).enabled).toBe(false);
    const ok = await auth.login({ email: "rec@acme.test", password: "new-strong-pass" });
    expect(ok.kind).toBe("authenticated");
    const old = await rejection(auth.login({ email: "rec@acme.test", password: "old-strong-pass" }));
    expect(old).toBeInstanceOf(InvalidCredentialsError);

    // Single use.
    const reuse = await rejection(consumeCustomerRecovery(init!.token, "another-strong-pass"));
    expect(reuse).toBeInstanceOf(RecoveryError);
    expect(reuse.status).toBe(409);
  });

  it("returns null for an unknown email (CLI reports nothing issued)", async () => {
    const init = await initCustomerRecovery("nobody@acme.test");
    expect(init).toBeNull();
  });

  it("rejects a weak new password", async () => {
    await provisionUser("rec2@acme.test", "old-strong-pass");
    const init = await initCustomerRecovery("rec2@acme.test");
    const e = await rejection(consumeCustomerRecovery(init!.token, "short"));
    expect(e).toBeInstanceOf(RecoveryError);
  });
});
