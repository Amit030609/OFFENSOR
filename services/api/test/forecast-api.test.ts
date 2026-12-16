/**
 * End-to-end API tests for the Offensor Forecast routes: generation, retrieval,
 * honesty (projections are labelled, never facts), RBAC and tenancy.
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

describe("Forecast API", () => {
  it("generates a labelled, probabilistic forecast and retrieves it", async () => {
    const { token } = await seedUser(orgA.id, "analyst@acme.example", "analyst");
    await ingestEvidence(tenant(orgA.id), {
      source: "manual",
      record: {
        schema: "offensor.evidence/v1",
        id: "F-1",
        asset: "https://acme.example",
        finding: "Open proven issue",
        severity: "critical",
        status: "open",
        proven: true,
        evidence: [{ kind: "note", sha256: "a".repeat(64) }],
      },
    });

    const gen = await api("POST", "/forecast", { token, body: { horizonDays: 90 } });
    expect(gen.status).toBe(201);
    const f = gen.json.forecast;
    expect(f.horizonDays).toBe(90);
    expect(["resilient", "managed", "developing", "exposed"]).toContain(f.tier);
    expect(f.projections.every((p: any) => p.kind === "projection" && p.disclaimer)).toBe(true);
    expect(f.disclaimer).toMatch(/not guarantees/i);

    const got = await api("GET", `/forecast/${f.id}`, { token });
    expect(got.status).toBe(200);
    expect(got.json.forecast.id).toBe(f.id);

    const list = await api("GET", "/forecast", { token });
    expect(list.json.forecasts.length).toBe(1);
    expect(list.json.latest.id).toBe(f.id);
  });

  it("forbids a viewer from generating a forecast but allows reading", async () => {
    const { token } = await seedUser(orgA.id, "viewer@acme.example", "viewer");
    const gen = await api("POST", "/forecast", { token, body: {} });
    expect(gen.status).toBe(403);
    const list = await api("GET", "/forecast", { token });
    expect(list.status).toBe(200);
  });

  it("does not leak forecasts across tenants", async () => {
    const orgB = await createOrganization({ name: "Globex", slug: "globex" });
    const a = await seedUser(orgA.id, "analyst@acme.example", "analyst");
    const b = await seedUser(orgB.id, "analyst@globex.example", "analyst");
    await api("POST", "/forecast", { token: a.token, body: {} });
    const listB = await api("GET", "/forecast", { token: b.token });
    expect(listB.json.forecasts.length).toBe(0);
  });
});
