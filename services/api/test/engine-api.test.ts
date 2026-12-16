/**
 * End-to-end API tests for the Offensor Engine routes over a real HTTP server
 * and real database: scope authorisation, run lifecycle, controlled execution
 * (safe modules emit signed Proof evidence; the live-exploitation module is
 * gated), emergency stop, and RBAC/tenant enforcement.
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

interface ApiResult {
  status: number;
  json: any;
}
async function api(method: string, path: string, opts: { token?: string; body?: unknown } = {}): Promise<ApiResult> {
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

const yesterday = () => new Date(Date.now() - 86_400_000).toISOString();
const tomorrow = () => new Date(Date.now() + 86_400_000).toISOString();

let orgA: Awaited<ReturnType<typeof createOrganization>>;
let orgB: Awaited<ReturnType<typeof createOrganization>>;

beforeEach(async () => {
  await resetDb();
  orgA = await createOrganization({ name: "Acme", slug: "acme" });
  orgB = await createOrganization({ name: "Globex", slug: "globex" });
});

async function authorisedScope(token: string): Promise<string> {
  const created = await api("POST", "/engine/scopes", {
    token,
    body: {
      name: "Authorised web assessment",
      domains: ["web_api"],
      targets: [{ identifier: "https://acme.example" }],
      windowStart: yesterday(),
      windowEnd: tomorrow(),
    },
  });
  expect(created.status).toBe(201);
  const approved = await api("POST", `/engine/scopes/${created.json.scope.id}/approve`, {
    token,
    body: { authorizedBy: "ciso@acme.example" },
  });
  expect(approved.status).toBe(200);
  expect(approved.json.scope.status).toBe("active");
  return created.json.scope.id;
}

describe("Engine API — scope + run lifecycle", () => {
  it("runs a full authorised assessment and returns signed, verifiable findings", async () => {
    const { token } = await seedUser(orgA.id, "operator@acme.example", "operator");
    const scopeId = await authorisedScope(token);

    const runRes = await api("POST", "/engine/runs", {
      token,
      body: {
        scopeId,
        name: "Acme web assessment",
        domain: "web_api",
        target: {
          identifier: "https://acme.example",
          metadata: {
            responseHeaders: {},
            tlsVersions: ["TLS1.2", "TLS1.0"],
            exposedPaths: ["/.git/config"],
          },
        },
      },
    });
    expect(runRes.status).toBe(201);
    const runId = runRes.json.run.id;
    expect(runRes.json.run.status).toBe("draft");

    const exec = await api("POST", `/engine/runs/${runId}/execute`, { token });
    expect(exec.status).toBe(200);
    expect(exec.json.run.status).toBe("completed");
    expect(exec.json.summary.findings).toBeGreaterThanOrEqual(3);
    expect(exec.json.summary.gated).toBeGreaterThanOrEqual(1);

    const detail = await api("GET", `/engine/runs/${runId}`, { token });
    expect(detail.status).toBe(200);
    expect(detail.json.findings.length).toBe(exec.json.summary.findings);
    expect(detail.json.steps.some((s: any) => s.status === "gated")).toBe(true);

    // The produced evidence is retrievable and trusted through the Proof API.
    const firstEvidenceId = detail.json.findings[0].evidenceId;
    const verify = await api("GET", `/proof/evidence/${firstEvidenceId}/verify`, { token });
    expect(verify.status).toBe(200);
    expect(verify.json.verification.trusted).toBe(true);
  });

  it("refuses to execute a run under a scope that is not approved", async () => {
    const { token } = await seedUser(orgA.id, "operator@acme.example", "operator");
    const draft = await api("POST", "/engine/scopes", {
      token,
      body: { name: "unapproved", domains: ["web_api"], targets: [{ identifier: "https://acme.example" }] },
    });
    const run = await api("POST", "/engine/runs", {
      token,
      body: { scopeId: draft.json.scope.id, name: "r", domain: "web_api", target: { identifier: "https://acme.example" } },
    });
    const exec = await api("POST", `/engine/runs/${run.json.run.id}/execute`, { token });
    expect(exec.status).toBe(403);
  });

  it("honours an emergency stop", async () => {
    const { token } = await seedUser(orgA.id, "operator@acme.example", "operator");
    const scopeId = await authorisedScope(token);
    const run = await api("POST", "/engine/runs", {
      token,
      body: {
        scopeId,
        name: "r",
        domain: "web_api",
        target: { identifier: "https://acme.example", metadata: { tlsVersions: ["TLS1.0"] } },
      },
    });
    const stop = await api("POST", `/engine/runs/${run.json.run.id}/stop`, { token });
    expect(stop.status).toBe(200);
    const exec = await api("POST", `/engine/runs/${run.json.run.id}/execute`, { token });
    expect(exec.json.run.status).toBe("stopped");
    expect(exec.json.summary.findings).toBe(0);
  });

  it("rejects a run whose target is outside the scope", async () => {
    const { token } = await seedUser(orgA.id, "operator@acme.example", "operator");
    const scopeId = await authorisedScope(token);
    const run = await api("POST", "/engine/runs", {
      token,
      body: { scopeId, name: "r", domain: "web_api", target: { identifier: "https://evil.example" } },
    });
    expect(run.status).toBe(400);
  });
});

describe("Engine API — RBAC + tenancy", () => {
  it("forbids a viewer from creating a scope but allows reading", async () => {
    const { token } = await seedUser(orgA.id, "viewer@acme.example", "viewer");
    const create = await api("POST", "/engine/scopes", {
      token,
      body: { name: "x", domains: ["web_api"], targets: [{ identifier: "t" }] },
    });
    expect(create.status).toBe(403);
    const list = await api("GET", "/engine/scopes", { token });
    expect(list.status).toBe(200);
  });

  it("forbids an analyst from executing a run", async () => {
    const op = await seedUser(orgA.id, "operator@acme.example", "operator");
    const an = await seedUser(orgA.id, "analyst@acme.example", "analyst");
    const scopeId = await authorisedScope(op.token);
    const run = await api("POST", "/engine/runs", {
      token: op.token,
      body: { scopeId, name: "r", domain: "web_api", target: { identifier: "https://acme.example" } },
    });
    const exec = await api("POST", `/engine/runs/${run.json.run.id}/execute`, { token: an.token });
    expect(exec.status).toBe(403);
  });

  it("does not leak scopes across tenants", async () => {
    const a = await seedUser(orgA.id, "operator@acme.example", "operator");
    const b = await seedUser(orgB.id, "operator@globex.example", "operator");
    await authorisedScope(a.token);
    const listB = await api("GET", "/engine/scopes", { token: b.token });
    expect(listB.json.scopes.length).toBe(0);
    const listA = await api("GET", "/engine/scopes", { token: a.token });
    expect(listA.json.scopes.length).toBe(1);
  });
});
