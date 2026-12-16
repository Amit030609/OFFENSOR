/**
 * End-to-end API tests for Offensor Labs: advisory CRUD, publish lifecycle,
 * library stats, RBAC enforcement and tenant isolation.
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
    method,
    headers,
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
beforeEach(async () => {
  await resetDb();
  orgA = await createOrganization({ name: "Acme", slug: "acme" });
});

describe("Labs API", () => {
  it("creates, publishes, filters and reports stats", async () => {
    const { token } = await seedUser(orgA.id, "operator@acme.example", "operator");

    const created = await api("POST", "/labs/advisories", {
      token,
      body: {
        title: "SSO password-spray uptick",
        category: "threat_intel",
        severity: "high",
        domains: ["identity_cloud"],
        summary: "Observed spray against the IdP.",
        references: [{ title: "SOC note", url: "https://soc.acme.example/1" }],
        tags: ["identity"],
      },
    });
    expect(created.status).toBe(201);
    const id = created.json.advisory.id;
    expect(created.json.advisory.status).toBe("draft");

    const pub = await api("POST", `/labs/advisories/${id}/status`, { token, body: { status: "published" } });
    expect(pub.status).toBe(200);
    expect(pub.json.advisory.publishedAt).toBeTruthy();

    const byDomain = await api("GET", "/labs/advisories?domain=identity_cloud", { token });
    expect(byDomain.json.advisories.length).toBe(1);
    const byOther = await api("GET", "/labs/advisories?domain=ot_ics", { token });
    expect(byOther.json.advisories.length).toBe(0);

    const stats = await api("GET", "/labs/stats", { token });
    expect(stats.json.stats.total).toBe(1);
    expect(stats.json.stats.byStatus.published).toBe(1);
    expect(stats.json.stats.byCategory.threat_intel).toBe(1);

    const one = await api("GET", `/labs/advisories/${id}`, { token });
    expect(one.status).toBe(200);
    expect(one.json.advisory.id).toBe(id);
  });

  it("lets a viewer read but not create", async () => {
    const { token } = await seedUser(orgA.id, "viewer@acme.example", "viewer");
    const read = await api("GET", "/labs/advisories", { token });
    expect(read.status).toBe(200);
    const create = await api("POST", "/labs/advisories", { token, body: { title: "x" } });
    expect(create.status).toBe(403);
  });

  it("does not leak advisories across tenants", async () => {
    const orgB = await createOrganization({ name: "Globex", slug: "globex" });
    const a = await seedUser(orgA.id, "analyst@acme.example", "analyst");
    const b = await seedUser(orgB.id, "analyst@globex.example", "analyst");
    const created = await api("POST", "/labs/advisories", { token: a.token, body: { title: "Acme only" } });
    const listB = await api("GET", "/labs/advisories", { token: b.token });
    expect(listB.json.advisories.length).toBe(0);
    const getB = await api("GET", `/labs/advisories/${created.json.advisory.id}`, { token: b.token });
    expect(getB.status).toBe(404);
  });
});
