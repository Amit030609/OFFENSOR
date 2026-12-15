/**
 * End-to-end API tests over a real HTTP server and a real database. These
 * exercise the full gateway path: login, bearer auth, RBAC + ABAC enforcement,
 * tenant isolation, audit, and session revocation.
 */

import { describe, it, expect, beforeEach, afterAll, beforeAll } from "vitest";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { tenant, type OrgId } from "@offensor/platform-core";
import { withAdmin, closeAllPools, createOrganization } from "@offensor/data";
import { registerUser, addMembership } from "@offensor/iam";
import { buildApp } from "../src/app.js";

let server: Server;
let base: string;

beforeAll(async () => {
  const app = buildApp();
  server = app.server;
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const addr = server.address() as AddressInfo;
  base = `http://127.0.0.1:${addr.port}`;
});

afterAll(async () => {
  await new Promise<void>((resolve, reject) =>
    server.close((err) => (err ? reject(err) : resolve())),
  );
  await closeAllPools();
});

async function resetDb(): Promise<void> {
  // users are global (no org FK), so truncate them explicitly alongside orgs.
  await withAdmin((db) => db.query("TRUNCATE users, organizations RESTART IDENTITY CASCADE"));
}

interface ApiResult {
  status: number;
  json: any;
}
async function api(
  method: string,
  path: string,
  opts: { token?: string; body?: unknown } = {},
): Promise<ApiResult> {
  const headers: Record<string, string> = {};
  if (opts.token) headers.authorization = `Bearer ${opts.token}`;
  if (opts.body !== undefined) headers["content-type"] = "application/json";
  const res = await fetch(`${base}${path}`, {
    method,
    headers,
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
  const json = res.status === 204 ? null : await res.json().catch(() => null);
  return { status: res.status, json };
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

describe("health + auth", () => {
  it("GET /health is public", async () => {
    const r = await api("GET", "/health");
    expect(r.status).toBe(200);
    expect(r.json.status).toBe("ok");
  });

  it("rejects an unknown route (404) and wrong method (405)", async () => {
    expect((await api("GET", "/nope")).status).toBe(404);
    expect((await api("DELETE", "/health")).status).toBe(405);
  });

  it("login fails with 401 for bad credentials", async () => {
    await seedUser(orgA.id, "admin@acme.com", "admin");
    const r = await api("POST", "/auth/login", { body: { email: "admin@acme.com", password: "wrong-password-x" } });
    expect(r.status).toBe(401);
    expect(r.json.error.code).toBe("invalid_credentials");
  });

  it("login validates the request body", async () => {
    const r = await api("POST", "/auth/login", { body: { email: "x@y.com" } });
    expect(r.status).toBe(400);
    expect(r.json.error.code).toBe("validation_failed");
  });

  it("GET /me requires a bearer token", async () => {
    expect((await api("GET", "/me")).status).toBe(401);
    const { token } = await seedUser(orgA.id, "admin@acme.com", "admin");
    const me = await api("GET", "/me", { token });
    expect(me.status).toBe(200);
    expect(me.json.orgId).toBe(orgA.id);
    expect(me.json.role).toBe("admin");
  });

  it("logout revokes the session", async () => {
    const { token } = await seedUser(orgA.id, "admin@acme.com", "admin");
    expect((await api("GET", "/me", { token })).status).toBe(200);
    expect((await api("POST", "/auth/logout", { token })).status).toBe(200);
    expect((await api("GET", "/me", { token })).status).toBe(401);
  });
});

describe("assets: RBAC + ABAC + audit", () => {
  it("admin can create and read an asset; it is audited", async () => {
    const { token } = await seedUser(orgA.id, "admin@acme.com", "admin");
    const created = await api("POST", "/assets", {
      token,
      body: { kind: "web_app", name: "Portal", identifier: "https://portal.acme", classification: "internal" },
    });
    expect(created.status).toBe(201);
    const id = created.json.asset.id;

    const got = await api("GET", `/assets/${id}`, { token });
    expect(got.status).toBe(200);
    expect(got.json.asset.name).toBe("Portal");

    const audit = await api("GET", "/audit", { token });
    expect(audit.status).toBe(200);
    expect(audit.json.entries.some((e: any) => e.action === "asset:create" && e.resourceId === id)).toBe(true);
  });

  it("viewer is blocked by RBAC from creating assets", async () => {
    const { token } = await seedUser(orgA.id, "viewer@acme.com", "viewer");
    const r = await api("POST", "/assets", {
      token,
      body: { kind: "host", name: "h", identifier: "10.0.0.9" },
    });
    expect(r.status).toBe(403);
    expect(r.json.error.code).toBe("permission_denied");
  });

  it("viewer is blocked by ABAC clearance from reading a confidential asset", async () => {
    const admin = await seedUser(orgA.id, "admin@acme.com", "admin");
    const viewer = await seedUser(orgA.id, "viewer@acme.com", "viewer");
    const created = await api("POST", "/assets", {
      token: admin.token,
      body: { kind: "data_store", name: "warehouse", identifier: "wh-1", classification: "confidential" },
    });
    expect(created.status).toBe(201);
    const id = created.json.asset.id;

    // admin (restricted clearance) can read it
    expect((await api("GET", `/assets/${id}`, { token: admin.token })).status).toBe(200);
    // viewer (public clearance) is denied by deny-above-clearance
    const denied = await api("GET", `/assets/${id}`, { token: viewer.token });
    expect(denied.status).toBe(403);
  });

  it("viewer cannot read the audit log (RBAC)", async () => {
    const { token } = await seedUser(orgA.id, "viewer@acme.com", "viewer");
    expect((await api("GET", "/audit", { token })).status).toBe(403);
  });
});

describe("tenant isolation over the API", () => {
  it("a user in org A cannot see org B's assets", async () => {
    const a = await seedUser(orgA.id, "admin@acme.com", "admin");
    const b = await seedUser(orgB.id, "admin@globex.com", "admin");

    const bAsset = await api("POST", "/assets", {
      token: b.token,
      body: { kind: "host", name: "b-secret", identifier: "10.1.1.1" },
    });
    const bId = bAsset.json.asset.id;

    // A's listing does not include B's asset
    const aList = await api("GET", "/assets", { token: a.token });
    expect(aList.json.assets.find((x: any) => x.id === bId)).toBeUndefined();

    // A fetching B's asset by id gets 404 (RLS hides it)
    expect((await api("GET", `/assets/${bId}`, { token: a.token })).status).toBe(404);
  });
});
