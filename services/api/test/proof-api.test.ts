/**
 * End-to-end API tests for the Offensor Proof routes over a real HTTP server
 * and real database: ingestion, retrieval, verification, scoring, control
 * mapping, export, retests, key management, and RBAC/tenant enforcement.
 */

import { describe, it, expect, beforeEach, afterAll, beforeAll } from "vitest";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { tenant, type OrgId } from "@offensor/platform-core";
import { withAdmin, closeAllPools, createOrganization, loadDotenv } from "@offensor/data";
import { registerUser, addMembership } from "@offensor/iam";
import { verifyPackage } from "@offensor/proof";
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

function sampleRecord(id: string, severity = "high") {
  return {
    schema: "offensor.evidence/v1",
    id,
    asset: "https://acme.example/login",
    finding: `SQL injection in ${id}`,
    severity,
    status: "open",
    proven: true,
    evidence: [
      { kind: "request", sha256: "a".repeat(64) },
      { kind: "response", sha256: "b".repeat(64) },
    ],
    controls: [{ framework: "iso27001", ref: "A.8.9" }],
  };
}

let orgA: Awaited<ReturnType<typeof createOrganization>>;
let orgB: Awaited<ReturnType<typeof createOrganization>>;

beforeEach(async () => {
  await resetDb();
  orgA = await createOrganization({ name: "Acme", slug: "acme" });
  orgB = await createOrganization({ name: "Globex", slug: "globex" });
});

describe("Proof evidence lifecycle over the API", () => {
  it("ingests, lists, reads, and verifies evidence", async () => {
    const { token } = await seedUser(orgA.id, "admin@acme.com", "admin");

    const created = await api("POST", "/proof/evidence", {
      token,
      body: { source: "arena", record: sampleRecord("API-1") },
    });
    expect(created.status).toBe(201);
    const id = created.json.evidence.id;
    expect(created.json.evidence.record.signature.alg).toBe("ed25519");

    const list = await api("GET", "/proof/evidence", { token });
    expect(list.status).toBe(200);
    expect(list.json.evidence.some((e: any) => e.id === id)).toBe(true);

    const detail = await api("GET", `/proof/evidence/${id}`, { token });
    expect(detail.status).toBe(200);
    expect(detail.json.evidence.finding).toContain("API-1");

    const verify = await api("GET", `/proof/evidence/${id}/verify`, { token });
    expect(verify.status).toBe(200);
    expect(verify.json.verification.trusted).toBe(true);
    expect(verify.json.verification.crypto.valid).toBe(true);
  });

  it("rejects an invalid evidence source", async () => {
    const { token } = await seedUser(orgA.id, "admin@acme.com", "admin");
    const r = await api("POST", "/proof/evidence", {
      token,
      body: { source: "bogus", record: sampleRecord("API-X") },
    });
    expect(r.status).toBe(400);
  });

  it("surfaces an overview dashboard payload", async () => {
    const { token } = await seedUser(orgA.id, "admin@acme.com", "admin");
    await api("POST", "/proof/evidence", { token, body: { source: "arena", record: sampleRecord("OV-1", "critical") } });
    const ov = await api("GET", "/proof/overview", { token });
    expect(ov.status).toBe(200);
    expect(ov.json.score.findings).toBe(1);
    expect(ov.json.score.score).toBeLessThan(1000);
    expect(ov.json.totals.evidence).toBe(1);
    expect(ov.json.signingKey.status).toBe("active");
  });

  it("maps evidence to frameworks and scores it", async () => {
    const { token } = await seedUser(orgA.id, "admin@acme.com", "admin");
    await api("POST", "/proof/evidence", { token, body: { source: "arena", record: sampleRecord("MAP-1") } });

    const mapping = await api("GET", "/proof/mapping", { token });
    const iso = mapping.json.mapping.frameworks.find((f: any) => f.framework.id === "iso27001");
    expect(iso.controls.find((c: any) => c.ref === "A.8.9").findingCount).toBe(1);

    const score = await api("GET", "/proof/score", { token });
    expect(score.json.score.findings).toBe(1);
  });

  it("records retests for a finding", async () => {
    const { token } = await seedUser(orgA.id, "admin@acme.com", "admin");
    await api("POST", "/proof/evidence", { token, body: { source: "arena", record: sampleRecord("RT-1") } });

    const r1 = await api("POST", "/proof/findings/RT-1/retests", { token, body: { passed: false, notes: "still open" } });
    expect(r1.status).toBe(201);
    expect(r1.json.retest.round).toBe(1);

    const list = await api("GET", "/proof/findings/RT-1/retests", { token });
    expect(list.json.retests).toHaveLength(1);
  });

  it("builds an export package that verifies offline and leaks no private key", async () => {
    const { token } = await seedUser(orgA.id, "admin@acme.com", "admin");
    await api("POST", "/proof/evidence", { token, body: { source: "arena", record: sampleRecord("EXP-1") } });
    await api("POST", "/proof/evidence", { token, body: { source: "engine", record: sampleRecord("EXP-2", "medium") } });

    const exp = await api("POST", "/proof/exports", { token, body: {} });
    expect(exp.status).toBe(201);
    expect(exp.json.manifest.recordCount).toBe(2);
    expect(exp.json.serialized).not.toContain("PRIVATE KEY");

    const result = verifyPackage(exp.json.package);
    expect(result.allTrusted).toBe(true);

    const listed = await api("GET", "/proof/exports", { token });
    expect(listed.json.exports).toHaveLength(1);
  });
});

describe("Proof RBAC and key management", () => {
  it("lets an analyst create evidence but blocks a viewer", async () => {
    const analyst = await seedUser(orgA.id, "analyst@acme.com", "analyst");
    const viewer = await seedUser(orgA.id, "viewer@acme.com", "viewer");

    const ok = await api("POST", "/proof/evidence", {
      token: analyst.token,
      body: { source: "manual", record: sampleRecord("RB-1"), classification: "internal" },
    });
    expect(ok.status).toBe(201);

    const denied = await api("POST", "/proof/evidence", {
      token: viewer.token,
      body: { source: "manual", record: sampleRecord("RB-2"), classification: "internal" },
    });
    expect(denied.status).toBe(403);
  });

  it("restricts signing-key management to admins/owners and rotates keys", async () => {
    const admin = await seedUser(orgA.id, "admin@acme.com", "admin");
    const analyst = await seedUser(orgA.id, "analyst@acme.com", "analyst");

    await api("POST", "/proof/evidence", { token: admin.token, body: { source: "arena", record: sampleRecord("K-1") } });

    expect((await api("GET", "/proof/keys", { token: analyst.token })).status).toBe(403);

    const keys = await api("GET", "/proof/keys", { token: admin.token });
    expect(keys.status).toBe(200);
    const firstActive = keys.json.keys.find((k: any) => k.status === "active").id;

    const rotate = await api("POST", "/proof/keys/rotate", { token: admin.token });
    expect(rotate.status).toBe(200);
    expect(rotate.json.active.id).not.toBe(firstActive);
    expect(rotate.json.retired.id).toBe(firstActive);
  });
});

describe("Proof tenant isolation over the API", () => {
  it("never discloses another tenant's evidence", async () => {
    const a = await seedUser(orgA.id, "admin@acme.com", "admin");
    const b = await seedUser(orgB.id, "admin@globex.com", "admin");

    const made = await api("POST", "/proof/evidence", { token: a.token, body: { source: "arena", record: sampleRecord("ISO-A") } });
    const aId = made.json.evidence.id;

    expect((await api("GET", `/proof/evidence/${aId}`, { token: b.token })).status).toBe(404);
    const bList = await api("GET", "/proof/evidence", { token: b.token });
    expect(bList.json.evidence).toHaveLength(0);
  });
});
