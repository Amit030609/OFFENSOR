/**
 * End-to-end API tests for Offensor Elite: engagement lifecycle, milestones,
 * deliverables, and the Engine+Proof rollup; RBAC and tenant isolation.
 */

import { describe, it, expect, beforeEach, afterAll, beforeAll } from "vitest";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { tenant, type OrgId } from "@offensor/platform-core";
import { withAdmin, closeAllPools, createOrganization, loadDotenv } from "@offensor/data";
import { registerUser, addMembership } from "@offensor/iam";
import { createScope, approveScope, createRun, executeRun } from "@offensor/engine";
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

async function seedActiveRun(orgId: OrgId, target = "https://acme.example") {
  const scope = await createScope(tenant(orgId), {
    name: "Acme external web",
    domains: ["web_api"],
    targets: [{ identifier: target }],
  });
  await approveScope(tenant(orgId), scope.id, "usr_APPROVER000000000000001");
  const run = await createRun(tenant(orgId), {
    scopeId: scope.id,
    name: "Acme web assessment",
    domain: "web_api",
    target: { identifier: target, metadata: { responseHeaders: {}, tlsVersions: ["TLS1.2", "TLS1.0"], exposedPaths: ["/.git/config"] } },
  });
  const outcome = await executeRun(tenant(orgId), run.id);
  return { scopeId: scope.id, findings: outcome.summary.findings ?? 0 };
}

let orgA: Awaited<ReturnType<typeof createOrganization>>;
beforeEach(async () => {
  await resetDb();
  orgA = await createOrganization({ name: "Acme", slug: "acme" });
});

describe("Elite API", () => {
  it("runs the full engagement lifecycle with milestones, deliverables and rollup", async () => {
    const { token } = await seedUser(orgA.id, "operator@acme.example", "operator");
    const run = await seedActiveRun(orgA.id);
    expect(run.findings).toBeGreaterThan(0);

    const create = await api("POST", "/elite/engagements", {
      token,
      body: { name: "Acme pentest", type: "penetration_test", scopeIds: [run.scopeId] },
    });
    expect(create.status).toBe(201);
    const id = create.json.engagement.id;

    await api("POST", `/elite/engagements/${id}/advance`, { token, body: { status: "scoping" } });
    const active = await api("POST", `/elite/engagements/${id}/advance`, { token, body: { status: "active" } });
    expect(active.json.engagement.status).toBe("active");
    expect(active.json.engagement.startedAt).toBeTruthy();

    const ms = await api("POST", `/elite/engagements/${id}/milestones`, { token, body: { title: "Kick-off" } });
    expect(ms.status).toBe(201);
    await api("POST", `/elite/milestones/${ms.json.milestone.id}/status`, { token, body: { status: "done" } });

    const dl = await api("POST", `/elite/engagements/${id}/deliverables`, {
      token,
      body: { title: "Final report", kind: "report", evidenceIds: ["evd_demo"] },
    });
    expect(dl.status).toBe(201);
    await api("POST", `/elite/deliverables/${dl.json.deliverable.id}/status`, { token, body: { status: "delivered" } });

    const ov = await api("GET", `/elite/engagements/${id}`, { token });
    expect(ov.status).toBe(200);
    expect(ov.json.overview.runs.total).toBe(1);
    expect(ov.json.overview.runs.findings).toBe(run.findings);
    expect(ov.json.overview.milestones.done).toBe(1);
    expect(ov.json.overview.deliverables.delivered).toBe(1);

    const list = await api("GET", "/elite/engagements", { token });
    expect(list.json.engagements.length).toBe(1);
  });

  it("lets a viewer read but not create", async () => {
    const { token } = await seedUser(orgA.id, "viewer@acme.example", "viewer");
    const read = await api("GET", "/elite/engagements", { token });
    expect(read.status).toBe(200);
    const create = await api("POST", "/elite/engagements", { token, body: { name: "x" } });
    expect(create.status).toBe(403);
  });

  it("does not leak engagements across tenants", async () => {
    const orgB = await createOrganization({ name: "Globex", slug: "globex" });
    const a = await seedUser(orgA.id, "operator@acme.example", "operator");
    const b = await seedUser(orgB.id, "operator@globex.example", "operator");
    const created = await api("POST", "/elite/engagements", { token: a.token, body: { name: "Acme pentest" } });
    const listB = await api("GET", "/elite/engagements", { token: b.token });
    expect(listB.json.engagements.length).toBe(0);
    const getB = await api("GET", `/elite/engagements/${created.json.engagement.id}`, { token: b.token });
    expect(getB.status).toBe(404);
  });
});
