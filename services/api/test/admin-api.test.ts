/**
 * End-to-end API tests for organisation & user administration (M8.5).
 *
 * Covers: listing members; inviting (find-or-create); changing roles; removing;
 * the RBAC boundary (admin manages, viewer is forbidden, analyst cannot read);
 * the last-owner guard; and tenant isolation (an admin can only ever see and
 * touch their own org's members).
 */
import { describe, it, expect, beforeEach, afterAll, beforeAll } from "vitest";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { tenant, type OrgId } from "@offensor/platform-core";
import { withAdmin, closeAllPools, createOrganization, loadDotenv } from "@offensor/data";
import { registerUser, addMembership } from "@offensor/iam";
import { buildApp } from "../src/app.js";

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
  await withAdmin((db) => db.query("TRUNCATE users, organizations RESTART IDENTITY CASCADE"));
}

async function api(method: string, path: string, opts: { token?: string; body?: unknown } = {}) {
  const headers: Record<string, string> = {};
  if (opts.token) headers.authorization = `Bearer ${opts.token}`;
  if (opts.body !== undefined) headers["content-type"] = "application/json";
  const res = await fetch(`${base}${path}`, {
    method, headers,
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
  const json = res.status === 204 ? null : await res.json().catch(() => null);
  return { status: res.status, json: json as any };
}

async function seedUser(orgId: OrgId, email: string, role: Parameters<typeof addMembership>[2]) {
  const u = await registerUser({ email, displayName: email, password: "a-strong-password" });
  await addMembership(tenant(orgId), u.id, role);
  const res = await api("POST", "/auth/login", { body: { email, password: "a-strong-password" } });
  return { user: u, token: res.json.token as string };
}

let orgA: Awaited<ReturnType<typeof createOrganization>>;
let orgB: Awaited<ReturnType<typeof createOrganization>>;

beforeEach(async () => {
  await resetDb();
  orgA = await createOrganization({ name: "Acme", slug: "acme" });
  orgB = await createOrganization({ name: "Globex", slug: "globex" });
});

describe("GET /admin/members + /admin/organization", () => {
  it("an admin lists their org's members and reads the org profile", async () => {
    const { token } = await seedUser(orgA.id, "admin@acme.com", "admin");
    await seedUser(orgA.id, "viewer@acme.com", "viewer");

    const members = await api("GET", "/admin/members", { token });
    expect(members.status).toBe(200);
    expect(members.json.members.map((m: any) => m.email).sort()).toEqual(["admin@acme.com", "viewer@acme.com"]);

    const org = await api("GET", "/admin/organization", { token });
    expect(org.status).toBe(200);
    expect(org.json.organization.name).toBe("Acme");
  });

  it("is forbidden to a viewer and an analyst (members:read is admin/owner only)", async () => {
    const { token: viewer } = await seedUser(orgA.id, "v@acme.com", "viewer");
    const { token: analyst } = await seedUser(orgA.id, "an@acme.com", "analyst");
    expect((await api("GET", "/admin/members", { token: viewer })).status).toBe(403);
    expect((await api("GET", "/admin/members", { token: analyst })).status).toBe(403);
  });

  it("requires authentication", async () => {
    expect((await api("GET", "/admin/members")).status).toBe(401);
  });
});

describe("POST /admin/members — invite", () => {
  it("an admin invites a new member", async () => {
    const { token } = await seedUser(orgA.id, "admin@acme.com", "admin");
    const res = await api("POST", "/admin/members", {
      token,
      body: { email: "new@acme.com", displayName: "New", role: "operator", initialPassword: "temp-pass-123456" },
    });
    expect(res.status).toBe(201);
    expect(res.json.member.email).toBe("new@acme.com");
    expect(res.json.member.role).toBe("operator");
    // The invited member can actually sign in with the initial password.
    const login = await api("POST", "/auth/login", { body: { email: "new@acme.com", password: "temp-pass-123456" } });
    expect(login.json.status).toBe("authenticated");
  });

  it("forbids a viewer from inviting", async () => {
    const { token } = await seedUser(orgA.id, "v@acme.com", "viewer");
    const res = await api("POST", "/admin/members", {
      token, body: { email: "x@acme.com", displayName: "X", role: "viewer", initialPassword: "temp-pass-123456" },
    });
    expect(res.status).toBe(403);
  });
});

describe("PATCH /admin/members/:id/role + DELETE", () => {
  it("changes a member's role and then removes them", async () => {
    const { token } = await seedUser(orgA.id, "owner@acme.com", "owner");
    const { user } = await seedUser(orgA.id, "u@acme.com", "viewer");

    const patch = await api("PATCH", `/admin/members/${user.id}/role`, { token, body: { role: "analyst" } });
    expect(patch.status).toBe(200);
    expect(patch.json.member.role).toBe("analyst");

    const del = await api("DELETE", `/admin/members/${user.id}`, { token });
    expect(del.status).toBe(200);
    const after = await api("GET", "/admin/members", { token });
    expect(after.json.members.map((m: any) => m.email)).not.toContain("u@acme.com");
  });

  it("enforces the last-owner guard over HTTP", async () => {
    const { user, token } = await seedUser(orgA.id, "solo-owner@acme.com", "owner");
    const demote = await api("PATCH", `/admin/members/${user.id}/role`, { token, body: { role: "admin" } });
    expect(demote.status).toBe(409);
    const remove = await api("DELETE", `/admin/members/${user.id}`, { token });
    expect(remove.status).toBe(409);
  });
});

describe("tenant isolation", () => {
  it("an admin cannot see or modify another org's members", async () => {
    const { token: adminA } = await seedUser(orgA.id, "admin@acme.com", "admin");
    const { user: bUser } = await seedUser(orgB.id, "member@globex.com", "viewer");

    // List is scoped to org A only.
    const list = await api("GET", "/admin/members", { token: adminA });
    expect(list.json.members.map((m: any) => m.email)).toEqual(["admin@acme.com"]);

    // Attempting to touch org B's member via org A's token is a 404 (RLS hides it).
    const patch = await api("PATCH", `/admin/members/${bUser.id}/role`, { token: adminA, body: { role: "admin" } });
    expect(patch.status).toBe(404);
  });
});
