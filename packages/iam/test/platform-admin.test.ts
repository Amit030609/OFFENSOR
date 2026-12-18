/**
 * Integration tests for platform Super Admin management operations (OPS-2a):
 * organisation lifecycle, cross-tenant user management, MFA enrolment +
 * login enforcement, and single-use account recovery — against a real DB.
 */
import { describe, it, expect, beforeEach, afterAll } from "vitest";
import { withAdmin, closeAllPools, createOrganization } from "@offensor/data";
import { registerUser } from "../src/users.js";
import { TokenService, generateTokenKeys } from "../src/tokens.js";
import {
  initBootstrap,
  consumeBootstrap,
  PlatformAuthService,
  InvalidPlatformCredentialsError,
  MfaRequiredError,
} from "../src/platform.js";
import {
  type PlatformActor,
  listOrganizations,
  getOrganizationDetail,
  createOrganizationAsPlatform,
  updateOrganization,
  setOrganizationStatus,
  inviteUserToOrg,
  setMemberRole,
  setUserStatus,
  revokeUserSessions,
  userAccessHistory,
  listModules,
  beginMfaEnrolment,
  confirmMfaEnrolment,
  disableMfa,
  initRecovery,
  consumeRecovery,
} from "../src/platform-admin.js";
import { SessionService } from "../src/sessions.js";
import { totpAt } from "../src/platform-mfa.js";

async function resetDb(): Promise<void> {
  await withAdmin((db) =>
    db.query(
      `TRUNCATE users, organizations, platform_admins, platform_sessions,
               platform_admin_events, platform_bootstrap, platform_recovery RESTART IDENTITY CASCADE`,
    ),
  );
}
async function rejection(p: Promise<unknown>): Promise<any> {
  try { await p; } catch (e) { return e; }
  throw new Error("expected rejection");
}

const keys = generateTokenKeys();
const tokens = new TokenService(keys);
const platformAuth = new PlatformAuthService(tokens);
const sessions = new SessionService(tokens);

const FOUNDER = { email: "founder@offensor.com", password: "a-very-strong-founder-pass", displayName: "Founder" };
let actor: PlatformActor;

beforeEach(async () => {
  await resetDb();
  const { token } = await initBootstrap();
  const admin = await consumeBootstrap({ token, ...FOUNDER });
  actor = { adminId: admin.id, label: admin.email };
});
afterAll(async () => {
  await closeAllPools();
});

describe("organisation management", () => {
  it("creates, lists, reads, renames and changes status", async () => {
    const created = await createOrganizationAsPlatform(actor, { name: "Acme Corp", slug: "acme-corp" });
    expect(created.name).toBe("Acme Corp");
    expect(created.status).toBe("active");

    const list = await listOrganizations();
    expect(list.some((o) => o.id === created.id)).toBe(true);

    const detail = await getOrganizationDetail(created.id);
    expect(detail?.slug).toBe("acme-corp");

    const renamed = await updateOrganization(actor, created.id, "Acme Incorporated");
    expect(renamed.name).toBe("Acme Incorporated");

    const suspended = await setOrganizationStatus(actor, created.id, "suspended");
    expect(suspended.status).toBe("suspended");
  });

  it("rejects an invalid slug", async () => {
    const err = await rejection(createOrganizationAsPlatform(actor, { name: "Bad", slug: "No Spaces!" }));
    expect(err.status).toBe(400);
  });

  it("suspending an org revokes its users' live sessions", async () => {
    const org = await createOrganization({ name: "Globex", slug: "globex" });
    const user = await registerUser({ email: "u@globex.com", displayName: "U", password: "a-strong-password" });
    await inviteUserToOrg(actor, { orgId: org.id, email: "u2@globex.com", displayName: "U2", role: "analyst", initialPassword: "init-password-1" });
    const { session } = await sessions.create(user.id, org.id);
    expect(session.revokedAt).toBeNull();

    await setOrganizationStatus(actor, org.id, "suspended");
    const row = await withAdmin((db) =>
      db.one<{ revoked_at: Date | null }>(`SELECT revoked_at FROM sessions WHERE id = $1`, [session.id]),
    );
    expect(row.revoked_at).not.toBeNull();
  });
});

describe("user management", () => {
  it("invites a user, changes role, deactivates (revoking sessions), and lists access history", async () => {
    const org = await createOrganization({ name: "Acme", slug: "acme" });
    const invited = await inviteUserToOrg(actor, {
      orgId: org.id, email: "owner@acme.com", displayName: "Owner", role: "owner", initialPassword: "init-password-1",
    });
    expect(invited.role).toBe("owner");
    expect(invited.initialPasswordSet).toBe(true);

    // A second owner so we can demote the first.
    await inviteUserToOrg(actor, { orgId: org.id, email: "owner2@acme.com", displayName: "Owner2", role: "owner", initialPassword: "init-password-2" });
    await setMemberRole(actor, org.id, invited.id, "analyst");
    const detail = await getOrganizationDetail(org.id);
    expect(detail?.users.find((u) => u.id === invited.id)?.role).toBe("analyst");

    const { session } = await sessions.create(invited.id, org.id);
    await setUserStatus(actor, invited.id, "disabled");
    const srow = await withAdmin((db) => db.one<{ revoked_at: Date | null }>(`SELECT revoked_at FROM sessions WHERE id=$1`, [session.id]));
    expect(srow.revoked_at).not.toBeNull();

    const history = await userAccessHistory(invited.id);
    expect(history.length).toBeGreaterThanOrEqual(1);
    expect(history[0]!.revoked).toBe(true);
  });

  it("refuses to demote the last remaining owner", async () => {
    const org = await createOrganization({ name: "Solo", slug: "solo" });
    const only = await inviteUserToOrg(actor, { orgId: org.id, email: "solo@x.com", displayName: "Solo", role: "owner", initialPassword: "init-password-1" });
    const err = await rejection(setMemberRole(actor, org.id, only.id, "viewer"));
    expect(err.status).toBe(409);
  });

  it("rejects a duplicate membership", async () => {
    const org = await createOrganization({ name: "Dup", slug: "dup" });
    await inviteUserToOrg(actor, { orgId: org.id, email: "d@x.com", displayName: "D", role: "analyst", initialPassword: "init-password-1" });
    const err = await rejection(inviteUserToOrg(actor, { orgId: org.id, email: "d@x.com", displayName: "D", role: "viewer", initialPassword: "init-password-2" }));
    expect(err.status).toBe(409);
  });

  it("revokeUserSessions revokes all live sessions", async () => {
    const org = await createOrganization({ name: "Rev", slug: "rev" });
    const u = await registerUser({ email: "r@x.com", displayName: "R", password: "a-strong-password" });
    await sessions.create(u.id, org.id);
    await sessions.create(u.id, org.id);
    const n = await revokeUserSessions(actor, u.id);
    expect(n).toBe(2);
  });
});

describe("modules", () => {
  it("lists only implemented, available modules", () => {
    const mods = listModules();
    expect(mods.length).toBeGreaterThan(0);
    expect(mods.every((m) => m.status === "available")).toBe(true);
    expect(mods.some((m) => m.key === "exposure")).toBe(true);
  });
});

describe("MFA enrolment + login enforcement", () => {
  it("enrols, enforces at login, and can be disabled", async () => {
    const { secret } = await beginMfaEnrolment(actor);
    // Wrong code is refused.
    const bad = await rejection(confirmMfaEnrolment(actor, "000000"));
    expect([401, 409]).toContain(bad.status);

    await confirmMfaEnrolment(actor, totpAt(secret));

    // Login now requires a code.
    const needs = await rejection(platformAuth.login(FOUNDER.email, FOUNDER.password));
    expect(needs).toBeInstanceOf(MfaRequiredError);

    // Wrong code → invalid credentials.
    const wrong = await rejection(platformAuth.login(FOUNDER.email, FOUNDER.password, "000000"));
    expect(wrong).toBeInstanceOf(InvalidPlatformCredentialsError);

    // Correct code → authenticated.
    const ok = await platformAuth.login(FOUNDER.email, FOUNDER.password, totpAt(secret));
    expect(ok.token).toBeTruthy();

    // Disable with a valid code; login no longer needs a code.
    await disableMfa(actor, totpAt(secret));
    const after = await platformAuth.login(FOUNDER.email, FOUNDER.password);
    expect(after.token).toBeTruthy();
  });
});

describe("account recovery (single-use)", () => {
  it("resets the password, clears MFA, and cannot be reused", async () => {
    const { secret } = await beginMfaEnrolment(actor);
    await confirmMfaEnrolment(actor, totpAt(secret));

    const { token } = await initRecovery(FOUNDER.email);
    await consumeRecovery(token, "a-brand-new-strong-pass");

    // Old password fails, new password works, and MFA no longer required.
    const oldTry = await rejection(platformAuth.login(FOUNDER.email, FOUNDER.password));
    expect(oldTry).toBeInstanceOf(InvalidPlatformCredentialsError);
    const ok = await platformAuth.login(FOUNDER.email, "a-brand-new-strong-pass");
    expect(ok.token).toBeTruthy();

    // The token cannot be reused.
    const reuse = await rejection(consumeRecovery(token, "yet-another-strong-pass"));
    expect(reuse.status).toBe(401);
  });

  it("rejects a weak new password", async () => {
    const { token } = await initRecovery(FOUNDER.email);
    const err = await rejection(consumeRecovery(token, "short"));
    expect(err.status).toBe(400);
  });
});
