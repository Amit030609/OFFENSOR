/**
 * End-to-end API tests for the Offensor Arena routes: campaigns, posture
 * snapshots, trend, and honest peer benchmarking — over a real HTTP server and
 * database, with RBAC and tenant isolation enforced.
 */

import { describe, it, expect, beforeEach, afterAll, beforeAll } from "vitest";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { tenant, type OrgId } from "@offensor/platform-core";
import { withAdmin, closeAllPools, createOrganization, loadDotenv } from "@offensor/data";
import { registerUser, addMembership } from "@offensor/iam";
import { ingestEvidence } from "@offensor/proof";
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

async function ingestFinding(orgId: OrgId, id: string, severity: string) {
  await ingestEvidence(tenant(orgId), {
    source: "manual",
    record: {
      schema: "offensor.evidence/v1",
      id,
      asset: "https://acme.example",
      finding: `Finding ${id}`,
      severity: severity as any,
      status: "open",
      proven: true,
      evidence: [{ kind: "note", sha256: "a".repeat(64) }],
    },
  });
}

let orgA: Awaited<ReturnType<typeof createOrganization>>;

beforeEach(async () => {
  await resetDb();
  orgA = await createOrganization({ name: "Acme", slug: "acme" });
});

describe("Arena API — campaigns & snapshots", () => {
  it("runs a campaign, captures posture, and reports a trend", async () => {
    const { token } = await seedUser(orgA.id, "analyst@acme.example", "analyst");

    const campaign = await api("POST", "/arena/campaigns", {
      token,
      body: { name: "Q1 validation", domains: ["web_api"] },
    });
    expect(campaign.status).toBe(201);
    const campaignId = campaign.json.campaign.id;

    await ingestFinding(orgA.id, "F-1", "critical");
    const snap1 = await api("POST", "/arena/snapshots", { token, body: { campaignId } });
    expect(snap1.status).toBe(201);
    expect(snap1.json.snapshot.findings).toBe(1);
    expect(["A", "B", "C", "D", "F"]).toContain(snap1.json.snapshot.grade);

    const snap2 = await api("POST", "/arena/snapshots", { token, body: {} });
    expect(snap2.status).toBe(201);

    const snaps = await api("GET", "/arena/snapshots", { token });
    expect(snaps.json.snapshots.length).toBe(2);
    expect(snaps.json.trend.samples).toBe(2);
    expect(["improving", "declining", "flat"]).toContain(snaps.json.trend.direction);

    const close = await api("POST", `/arena/campaigns/${campaignId}/close`, { token });
    expect(close.json.campaign.status).toBe("closed");
  });

  it("benchmark is honest about an insufficient cohort", async () => {
    const { token } = await seedUser(orgA.id, "analyst@acme.example", "analyst");
    await api("POST", "/arena/snapshots", { token, body: {} });
    const b = await api("GET", "/arena/benchmark", { token });
    expect(b.status).toBe(200);
    expect(b.json.benchmark.status).toBe("insufficient_peers");
    expect(b.json.benchmark.source).toBe("offensor-platform-cohort");
  });
});

describe("Arena API — RBAC & tenancy", () => {
  it("forbids a viewer from capturing a snapshot but allows reading", async () => {
    const { token } = await seedUser(orgA.id, "viewer@acme.example", "viewer");
    const capture = await api("POST", "/arena/snapshots", { token, body: {} });
    expect(capture.status).toBe(403);
    const read = await api("GET", "/arena/snapshots", { token });
    expect(read.status).toBe(200);
  });

  it("does not leak campaigns across tenants", async () => {
    const orgB = await createOrganization({ name: "Globex", slug: "globex" });
    const a = await seedUser(orgA.id, "analyst@acme.example", "analyst");
    const b = await seedUser(orgB.id, "analyst@globex.example", "analyst");
    await api("POST", "/arena/campaigns", { token: a.token, body: { name: "A only" } });
    const listB = await api("GET", "/arena/campaigns", { token: b.token });
    expect(listB.json.campaigns.length).toBe(0);
  });
});
