/**
 * End-to-end API tests for the AI threat-intelligence layer (M8.4).
 *
 * Covers: the deterministic brief lifecycle over HTTP, the model-provider
 * awaiting-credentials boundary, RBAC (configuring a provider is admin/owner-
 * only; an analyst may generate briefs; a viewer is read-only), and tenant
 * isolation across the /intel/* surface.
 */

import { describe, it, expect, beforeEach, afterAll, beforeAll } from "vitest";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { tenant, type OrgId } from "@offensor/platform-core";
import { withAdmin, closeAllPools, createOrganization, loadDotenv } from "@offensor/data";
import { registerUser, addMembership } from "@offensor/iam";
import { ingestIntel } from "@offensor/darkwatch";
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

async function seedSignals(orgId: OrgId) {
  const c = tenant(orgId);
  await ingestIntel(c, {
    category: "credential_exposure", title: "Exposed admin credentials for web-03",
    providerKey: "demo", sourceRef: "s-1", severity: "high", confidence: "medium",
    assetRef: "web-03.acme.example", indicators: [{ type: "domain", value: "acme.example" }], simulated: false,
  });
  await ingestIntel(c, {
    category: "credential_exposure", title: "Credential reuse detected on web-03",
    providerKey: "demo", sourceRef: "s-2", severity: "critical", confidence: "high",
    assetRef: "web-03.acme.example", indicators: [{ type: "domain", value: "acme.example" }], simulated: false,
  });
}

let orgA: Awaited<ReturnType<typeof createOrganization>>;
beforeEach(async () => {
  await resetDb();
  orgA = await createOrganization({ name: "Acme", slug: "acme" });
});

describe("intel API (M8.4)", () => {
  it("generates a deterministic, cited brief and retrieves it", async () => {
    const admin = await seedUser(orgA.id, "lead@acme.test", "admin");
    await seedSignals(orgA.id);

    const gen = await api("POST", "/intel/briefs", { token: admin.token, body: { kind: "exposure_brief" } });
    expect(gen.status).toBe(200);
    expect(gen.json.brief.modelMode).toBe("deterministic");
    expect(gen.json.brief.claims.length).toBeGreaterThan(0);
    for (const cl of gen.json.brief.claims) expect(cl.citations.length).toBeGreaterThan(0);

    const id = gen.json.brief.id;
    const list = await api("GET", "/intel/briefs", { token: admin.token });
    expect(list.json.briefs.some((b: any) => b.id === id)).toBe(true);

    const one = await api("GET", `/intel/briefs/${id}`, { token: admin.token });
    expect(one.status).toBe(200);
    expect(one.json.brief.id).toBe(id);
    expect(one.json.brief.disclaimer).toBeTruthy();
  });

  it("enforces the model-provider awaiting-credentials boundary", async () => {
    const admin = await seedUser(orgA.id, "lead@acme.test", "admin");

    const providers = await api("GET", "/intel/providers", { token: admin.token });
    expect(providers.json.providers.every((p: any) => p.status === "not_configured")).toBe(true);

    const configure = await api("POST", "/intel/providers/anthropic/configure", { token: admin.token });
    expect(configure.json.provider.status).toBe("awaiting_credentials");
    expect(configure.json.provider.available).toBe(false);

    const provision = await api("POST", "/intel/providers/anthropic/provision", {
      token: admin.token, body: { credentialRef: "secretref://vault/anthropic" },
    });
    expect(provision.json.provider.status).toBe("configured");
    expect(provision.json.provider.available).toBe(true);

    await seedSignals(orgA.id);
    const brief = await api("POST", "/intel/briefs", { token: admin.token, body: {} });
    expect(brief.json.brief.modelMode).toBe("model_assisted");
  });

  it("RBAC: analyst may generate briefs but not configure a provider", async () => {
    const analyst = await seedUser(orgA.id, "analyst@acme.test", "analyst");
    await seedSignals(orgA.id);

    const gen = await api("POST", "/intel/briefs", { token: analyst.token, body: {} });
    expect(gen.status).toBe(200);

    const configure = await api("POST", "/intel/providers/anthropic/configure", { token: analyst.token });
    expect(configure.status).toBe(403);
  });

  it("RBAC: viewer is read-only on intel", async () => {
    const viewer = await seedUser(orgA.id, "viewer@acme.test", "viewer");
    const overview = await api("GET", "/intel/overview", { token: viewer.token });
    expect(overview.status).toBe(200);
    const gen = await api("POST", "/intel/briefs", { token: viewer.token, body: {} });
    expect(gen.status).toBe(403);
  });

  it("does not leak briefs across tenants", async () => {
    const admin = await seedUser(orgA.id, "lead@acme.test", "admin");
    await seedSignals(orgA.id);
    const gen = await api("POST", "/intel/briefs", { token: admin.token, body: {} });
    const id = gen.json.brief.id;

    const orgB = await createOrganization({ name: "Rival", slug: "rival" });
    const other = await seedUser(orgB.id, "lead@rival.test", "admin");

    const list = await api("GET", "/intel/briefs", { token: other.token });
    expect(list.json.briefs).toHaveLength(0);
    const one = await api("GET", `/intel/briefs/${id}`, { token: other.token });
    expect(one.status).toBe(404);
  });

  it("requires authentication", async () => {
    const overview = await api("GET", "/intel/overview");
    expect(overview.status).toBe(401);
  });
});
