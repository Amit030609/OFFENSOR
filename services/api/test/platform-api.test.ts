/**
 * End-to-end API tests for the Platform Super Admin control plane (OPS-1).
 *
 * Covers: the single-use founder bootstrap over HTTP and its guards; platform
 * login + me + overview + events; and — critically — the SEPARATION between the
 * platform and tenant authentication surfaces: a tenant session token must be
 * refused by every /platform/* route, and a platform token must be refused by
 * tenant routes. Neither can be used to reach the other's data.
 */
import { describe, it, expect, beforeEach, afterAll, beforeAll } from "vitest";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { tenant, type OrgId } from "@offensor/platform-core";
import { withAdmin, closeAllPools, createOrganization, loadDotenv } from "@offensor/data";
import { registerUser, addMembership, initBootstrap, initRecovery, totpAt } from "@offensor/iam";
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
      `TRUNCATE users, organizations, platform_admins, platform_sessions,
               platform_admin_events, platform_bootstrap, platform_recovery RESTART IDENTITY CASCADE`,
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

const FOUNDER = { email: "founder@offensor.com", password: "a-very-strong-founder-pass", displayName: "Founder" };

/** Run the CLI-equivalent bootstrap init + the HTTP consume; return nothing. */
async function provisionFounder(): Promise<void> {
  const { token } = await initBootstrap();
  const res = await api("POST", "/platform/bootstrap", { body: { token, ...FOUNDER } });
  expect(res.status).toBe(201);
}

async function platformToken(): Promise<string> {
  const res = await api("POST", "/platform/auth/login", { body: { email: FOUNDER.email, password: FOUNDER.password } });
  expect(res.status).toBe(200);
  return res.json.token as string;
}

async function tenantToken(orgId: OrgId, email: string): Promise<string> {
  const u = await registerUser({ email, displayName: email, password: "a-strong-password" });
  await addMembership(tenant(orgId), u.id, "owner");
  const res = await api("POST", "/auth/login", { body: { email, password: "a-strong-password" } });
  return res.json.token as string;
}

beforeEach(async () => {
  await resetDb();
});

describe("founder bootstrap over HTTP", () => {
  it("provisions the founder, then refuses a second bootstrap", async () => {
    const { token } = await initBootstrap();
    const first = await api("POST", "/platform/bootstrap", { body: { token, ...FOUNDER } });
    expect(first.status).toBe(201);
    expect(first.json.admin.email).toBe(FOUNDER.email);

    const second = await api("POST", "/platform/bootstrap", {
      body: { token, email: "other@offensor.com", password: "another-strong-pass", displayName: "Other" },
    });
    expect(second.status).toBe(409);
  });

  it("rejects a bad bootstrap token", async () => {
    await initBootstrap();
    const res = await api("POST", "/platform/bootstrap", { body: { token: "wrong", ...FOUNDER } });
    expect(res.status).toBe(401);
    expect(res.json.error.code).toBe("bootstrap_failed");
  });
});

describe("platform login + console surface", () => {
  it("logs in and serves me / overview / events", async () => {
    await provisionFounder();
    const token = await platformToken();

    const me = await api("GET", "/platform/me", { token });
    expect(me.status).toBe(200);
    expect(me.json.email).toBe(FOUNDER.email);
    expect(me.json.isFounder).toBe(true);

    // Seed some tenants so overview counts are meaningful.
    await createOrganization({ name: "Acme", slug: "acme" });
    await createOrganization({ name: "Globex", slug: "globex" });

    const ov = await api("GET", "/platform/overview", { token });
    expect(ov.status).toBe(200);
    expect(ov.json.organizations.total).toBe(2);
    expect(ov.json.platformAdmins.active).toBe(1);

    const events = await api("GET", "/platform/events", { token });
    expect(events.status).toBe(200);
    expect(events.json.items.some((e: any) => e.action === "platform:login")).toBe(true);
  });

  it("rejects a wrong platform password", async () => {
    await provisionFounder();
    const res = await api("POST", "/platform/auth/login", { body: { email: FOUNDER.email, password: "nope-nope-nope" } });
    expect(res.status).toBe(401);
  });

  it("revokes the session on logout", async () => {
    await provisionFounder();
    const token = await platformToken();
    expect((await api("POST", "/platform/auth/logout", { token })).status).toBe(200);
    expect((await api("GET", "/platform/me", { token })).status).toBe(401);
  });
});

describe("platform / tenant separation at the API edge", () => {
  it("refuses unauthenticated access to platform routes", async () => {
    expect((await api("GET", "/platform/overview")).status).toBe(401);
    expect((await api("GET", "/platform/me")).status).toBe(401);
  });

  it("refuses a TENANT token on platform routes", async () => {
    await provisionFounder();
    const org = await createOrganization({ name: "Acme", slug: "acme" });
    const tToken = await tenantToken(org.id, "owner@acme.com");

    expect((await api("GET", "/platform/overview", { token: tToken })).status).toBe(401);
    expect((await api("GET", "/platform/me", { token: tToken })).status).toBe(401);
    expect((await api("GET", "/platform/events", { token: tToken })).status).toBe(401);
  });

  it("refuses a PLATFORM token on tenant routes", async () => {
    await provisionFounder();
    const pToken = await platformToken();

    // A tenant route (requireAuth) must not accept a platform session token.
    const assets = await api("GET", "/assets", { token: pToken });
    expect(assets.status).toBe(401);
    const me = await api("GET", "/me", { token: pToken });
    expect(me.status).toBe(401);
  });

  it("refuses a TENANT token on platform management routes", async () => {
    await provisionFounder();
    const org = await createOrganization({ name: "Acme", slug: "acme" });
    const tToken = await tenantToken(org.id, "owner@acme.com");
    expect((await api("GET", "/platform/organizations", { token: tToken })).status).toBe(401);
    expect((await api("POST", "/platform/organizations", { token: tToken, body: { name: "X", slug: "x-org-1" } })).status).toBe(401);
    expect((await api("GET", "/platform/modules", { token: tToken })).status).toBe(401);
  });
});

describe("organisation + user management over HTTP", () => {
  it("creates an org and invites its administrator (the founder acceptance path)", async () => {
    await provisionFounder();
    const token = await platformToken();

    const created = await api("POST", "/platform/organizations", { token, body: { name: "Meridian Financial", slug: "meridian-ops2" } });
    expect(created.status).toBe(201);
    const orgId = created.json.organization.id as string;

    const invited = await api("POST", `/platform/organizations/${orgId}/users`, {
      token,
      body: { email: "admin@meridian-ops2.com", displayName: "Meridian Admin", role: "owner", initialPassword: "init-password-123" },
    });
    expect(invited.status).toBe(201);
    expect(invited.json.user.role).toBe("owner");

    // The invited admin can now actually sign in to their org (real credential).
    const login = await api("POST", "/auth/login", { body: { email: "admin@meridian-ops2.com", password: "init-password-123" } });
    expect(login.status).toBe(200);
    expect(login.json.status).toBe("authenticated");

    // The org detail reflects the new member.
    const detail = await api("GET", `/platform/organizations/${orgId}`, { token });
    expect(detail.json.organization.users.some((u: any) => u.email === "admin@meridian-ops2.com")).toBe(true);

    // Suspending the org works and is reflected in the list.
    const susp = await api("POST", `/platform/organizations/${orgId}/status`, { token, body: { status: "suspended" } });
    expect(susp.json.organization.status).toBe("suspended");
  });

  it("lists modules and the audit trail reflects management actions", async () => {
    await provisionFounder();
    const token = await platformToken();
    const mods = await api("GET", "/platform/modules", { token });
    expect(mods.status).toBe(200);
    expect(mods.json.items.length).toBeGreaterThan(0);

    await api("POST", "/platform/organizations", { token, body: { name: "Audited Co", slug: "audited-co" } });
    const events = await api("GET", "/platform/events", { token });
    expect(events.json.items.some((e: any) => e.action === "platform:org.create")).toBe(true);
  });
});

describe("MFA over HTTP", () => {
  it("enrols MFA and then enforces it at login", async () => {
    await provisionFounder();
    const token = await platformToken();

    const begin = await api("POST", "/platform/mfa/begin", { token });
    expect(begin.status).toBe(200);
    const secret = begin.json.secret as string;
    expect(begin.json.otpauthUri).toContain("otpauth://totp/");

    const confirm = await api("POST", "/platform/mfa/confirm", { token, body: { code: totpAt(secret) } });
    expect(confirm.status).toBe(200);

    // Login without a code is told MFA is required (200, not a credential error).
    const noCode = await api("POST", "/platform/auth/login", { body: { email: FOUNDER.email, password: FOUNDER.password } });
    expect(noCode.status).toBe(200);
    expect(noCode.json.status).toBe("mfa_required");

    // Login with the correct code authenticates.
    const withCode = await api("POST", "/platform/auth/login", { body: { email: FOUNDER.email, password: FOUNDER.password, mfaCode: totpAt(secret) } });
    expect(withCode.status).toBe(200);
    expect(withCode.json.status).toBe("authenticated");
  });
});

describe("account recovery over HTTP", () => {
  it("consumes a CLI-issued token to reset the password", async () => {
    await provisionFounder();
    const { token: recoveryToken } = await initRecovery(FOUNDER.email);
    const res = await api("POST", "/platform/recovery/consume", { body: { token: recoveryToken, newPassword: "a-fresh-strong-password" } });
    expect(res.status).toBe(200);

    const login = await api("POST", "/platform/auth/login", { body: { email: FOUNDER.email, password: "a-fresh-strong-password" } });
    expect(login.json.status).toBe("authenticated");

    const reuse = await api("POST", "/platform/recovery/consume", { body: { token: recoveryToken, newPassword: "another-strong-password" } });
    expect(reuse.status).toBe(401);
  });
});
