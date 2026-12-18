/**
 * End-to-end API tests for the CUSTOMER account lifecycle (OPS-3a):
 * admin-created invitations, public acceptance, login MFA enforcement, password
 * recovery, rate limiting, tenant isolation of invitations, and the
 * non-negotiable separation from the platform Super Admin surface.
 */
import { describe, it, expect, beforeEach, afterAll, beforeAll } from "vitest";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { tenant, type OrgId, type UserId } from "@offensor/platform-core";
import { withAdmin, closeAllPools, createOrganization, loadDotenv } from "@offensor/data";
import { registerUser, addMembership, initCustomerRecovery, totpAt } from "@offensor/iam";
import { buildApp, resetLoginLimiter } from "../src/app.js";

loadDotenv();
if (!process.env.OFFENSOR_KMS_MASTER_KEY) {
  process.env.OFFENSOR_KMS_MASTER_KEY = Buffer.alloc(32, 7).toString("base64");
  process.env.OFFENSOR_KMS_MASTER_KEY_ID = "mk-test";
}

let server: Server;
let base: string;

beforeAll(async () => {
  const app = buildApp();
  server = app.server;
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(async () => {
  await new Promise<void>((resolve, reject) => server.close((e) => (e ? reject(e) : resolve())));
  await closeAllPools();
});

async function resetDb(): Promise<void> {
  resetLoginLimiter();
  await withAdmin((db) =>
    db.query(
      `TRUNCATE users, user_credentials, org_memberships, sessions, organizations,
               user_mfa, user_invitations, user_recovery, audit_log,
               platform_admins, platform_sessions, platform_admin_events,
               platform_bootstrap, platform_recovery RESTART IDENTITY CASCADE`,
    ),
  );
}

async function api(method: string, path: string, opts: { token?: string; body?: unknown } = {}) {
  const headers: Record<string, string> = {};
  if (opts.token) headers.authorization = `Bearer ${opts.token}`;
  if (opts.body !== undefined) headers["content-type"] = "application/json";
  const res = await fetch(`${base}${path}`, {
    method,
    headers,
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
  const json = res.status === 204 ? null : await res.json().catch(() => null);
  return { status: res.status, json: json as any };
}

/** Create an org with an owner (password set) and return its id, the owner's token. */
async function orgWithOwner(
  slug: string,
  ownerEmail = `owner@${slug}.test`,
): Promise<{ orgId: OrgId; ownerToken: string; ownerId: UserId }> {
  const org = await createOrganization({ name: slug, slug });
  const owner = await registerUser({ email: ownerEmail, displayName: "Owner", password: "owner-strong-pass" });
  await addMembership(tenant(org.id as OrgId), owner.id, "owner");
  const login = await api("POST", "/auth/login", { body: { email: ownerEmail, password: "owner-strong-pass" } });
  expect(login.status).toBe(200);
  return { orgId: org.id as OrgId, ownerToken: login.json.token as string, ownerId: owner.id };
}

beforeEach(resetDb);

describe("invitation → acceptance → login", () => {
  it("an admin invites, the invitee accepts and signs in with their own password", async () => {
    const { ownerToken } = await orgWithOwner("acme");

    const invite = await api("POST", "/admin/invitations", {
      token: ownerToken,
      body: { email: "dana@acme.test", displayName: "Dana", role: "admin" },
    });
    expect(invite.status).toBe(201);
    const token = invite.json.token as string;
    expect(token).toBeTruthy();

    // Public preview shows who/what, no secrets.
    const preview = await api("GET", `/auth/invitations/${token}`);
    expect(preview.status).toBe(200);
    expect(preview.json.invitation.email).toBe("dana@acme.test");
    expect(preview.json.invitation.valid).toBe(true);
    expect(preview.json.invitation.token).toBeUndefined();

    // Accept with a self-set password.
    const accept = await api("POST", "/auth/invitations/accept", { body: { token, password: "dana-strong-pass" } });
    expect(accept.status).toBe(201);

    // The new member can sign in.
    const login = await api("POST", "/auth/login", { body: { email: "dana@acme.test", password: "dana-strong-pass" } });
    expect(login.status).toBe(200);
    expect(login.json.status).toBe("authenticated");

    // The invitation is spent.
    const reuse = await api("POST", "/auth/invitations/accept", { body: { token, password: "dana-strong-pass" } });
    expect(reuse.status).toBe(409);
  });

  it("a non-manager role cannot create an invitation (403)", async () => {
    const { orgId, ownerToken } = await orgWithOwner("beta");
    // Invite a viewer, accept, then try to invite from the viewer's session.
    const inv = await api("POST", "/admin/invitations", {
      token: ownerToken, body: { email: "v@beta.test", displayName: "V", role: "viewer" },
    });
    await api("POST", "/auth/invitations/accept", { body: { token: inv.json.token, password: "viewer-strong-pass" } });
    const vlogin = await api("POST", "/auth/login", { body: { email: "v@beta.test", password: "viewer-strong-pass" } });
    const asViewer = await api("POST", "/admin/invitations", {
      token: vlogin.json.token, body: { email: "x@beta.test", displayName: "X", role: "admin" },
    });
    expect(asViewer.status).toBe(403);
    void orgId;
  });

  it("isolates invitations per tenant (one org cannot revoke another's)", async () => {
    const a = await orgWithOwner("org-a");
    const b = await orgWithOwner("org-b");
    const inv = await api("POST", "/admin/invitations", {
      token: a.ownerToken, body: { email: "p@org-a.test", displayName: "P", role: "admin" },
    });
    const invId = inv.json.invitation.id as string;
    // Org B's owner does not see it, and cannot revoke it.
    const bList = await api("GET", "/admin/invitations", { token: b.ownerToken });
    expect(bList.json.invitations.find((i: any) => i.id === invId)).toBeUndefined();
    const revoke = await api("POST", `/admin/invitations/${invId}/revoke`, { token: b.ownerToken });
    expect(revoke.status).toBe(404);
  });
});

describe("login MFA over HTTP", () => {
  it("enrols MFA then requires a code at the next login", async () => {
    const { ownerToken } = await orgWithOwner("mfaco");
    const begin = await api("POST", "/auth/mfa/begin", { token: ownerToken });
    expect(begin.status).toBe(200);
    const secret = begin.json.enrolment.secret as string;
    const confirm = await api("POST", "/auth/mfa/confirm", { token: ownerToken, body: { code: totpAt(secret) } });
    expect(confirm.status).toBe(200);

    // Password-only login now returns mfa_required (not a token).
    const need = await api("POST", "/auth/login", { body: { email: "owner@mfaco.test", password: "owner-strong-pass" } });
    expect(need.status).toBe(200);
    expect(need.json.status).toBe("mfa_required");
    expect(need.json.token).toBeUndefined();

    // With a valid code, login succeeds.
    const ok = await api("POST", "/auth/login", {
      body: { email: "owner@mfaco.test", password: "owner-strong-pass", mfaCode: totpAt(secret) },
    });
    expect(ok.status).toBe(200);
    expect(ok.json.status).toBe("authenticated");
  });
});

describe("password recovery over HTTP", () => {
  it("consumes a recovery token (minted by CLI equivalent) and resets the password", async () => {
    await orgWithOwner("recco", "user@recco.test");
    const init = await initCustomerRecovery("user@recco.test");
    expect(init).not.toBeNull();
    const consume = await api("POST", "/auth/recover/consume", {
      body: { token: init!.token, newPassword: "brand-new-pass" },
    });
    expect(consume.status).toBe(200);

    const ok = await api("POST", "/auth/login", { body: { email: "user@recco.test", password: "brand-new-pass" } });
    expect(ok.status).toBe(200);
    // A reused token is rejected.
    const reuse = await api("POST", "/auth/recover/consume", {
      body: { token: init!.token, newPassword: "yet-another-pass" },
    });
    expect(reuse.status).toBe(409);
  });
});

describe("separation from the platform Super Admin surface", () => {
  it("a tenant (customer) token cannot reach any /platform/* management route", async () => {
    const { ownerToken } = await orgWithOwner("sep");
    for (const [method, path] of [
      ["GET", "/platform/overview"],
      ["GET", "/platform/organizations"],
      ["GET", "/platform/events"],
    ] as const) {
      const r = await api(method, path, { token: ownerToken });
      expect(r.status).toBe(401);
    }
  });

  it("accepting an invitation creates no platform admin", async () => {
    const { ownerToken } = await orgWithOwner("noesc");
    const inv = await api("POST", "/admin/invitations", {
      token: ownerToken, body: { email: "ne@noesc.test", displayName: "NE", role: "admin" },
    });
    await api("POST", "/auth/invitations/accept", { body: { token: inv.json.token, password: "ne-strong-pass" } });
    const count = await withAdmin((db) => db.one<{ n: string }>(`SELECT count(*)::text AS n FROM platform_admins`));
    expect(Number(count.n)).toBe(0);
  });
});
