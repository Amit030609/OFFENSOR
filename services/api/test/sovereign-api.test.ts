/**
 * End-to-end API tests for Offensor Sovereign: residency profile, processing
 * records, subprocessors, honest posture, deployment-config artifact; RBAC and
 * tenant isolation.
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

describe("Sovereign API", () => {
  it("governs residency, inventory and subprocessors, then renders posture + config", async () => {
    const { token } = await seedUser(orgA.id, "operator@acme.example", "operator");

    const put = await api("PUT", "/sovereign/profile", {
      token,
      body: { residencyRegion: "eu-west", deploymentModel: "dedicated_cloud", encryptionPosture: "customer_managed_key", attested: true },
    });
    expect(put.status).toBe(200);
    expect(put.json.profile.residencyRegion).toBe("eu-west");

    const rec = await api("POST", "/sovereign/processing", {
      token, body: { dataCategory: "evidence", residencyRegion: "eu-west", containsPii: true, retentionDays: 365 },
    });
    expect(rec.status).toBe(201);

    const sub = await api("POST", "/sovereign/subprocessors", { token, body: { name: "USVendor", region: "us" } });
    expect(sub.status).toBe(201);

    const posture = await api("GET", "/sovereign/posture", { token });
    expect(posture.status).toBe(200);
    expect(posture.json.posture.configured).toBe(true);
    expect(posture.json.posture.counts.outOfRegionSubprocessors).toBe(1);
    expect(posture.json.posture.enforcement).toMatch(/not technically enforced/i);

    // Removing the out-of-region subprocessor clears the flag.
    await api("POST", `/sovereign/subprocessors/${sub.json.subprocessor.id}/status`, { token, body: { status: "removed" } });
    const posture2 = await api("GET", "/sovereign/posture", { token });
    expect(posture2.json.posture.counts.outOfRegionSubprocessors).toBe(0);

    const cfg = await api("GET", "/sovereign/deployment-config", { token });
    expect(cfg.status).toBe(200);
    expect(cfg.json.config.kind).toBe("SovereignDeployment");
    expect(cfg.json.config.status).toBe("configuration_only");
    expect(cfg.json.config.residency.region).toBe("eu-west");
    expect(cfg.json.config.dataPlane.categories.length).toBe(1);
  });

  it("lets a viewer read but not change the profile", async () => {
    const { token } = await seedUser(orgA.id, "viewer@acme.example", "viewer");
    const read = await api("GET", "/sovereign/posture", { token });
    expect(read.status).toBe(200);
    const put = await api("PUT", "/sovereign/profile", { token, body: { residencyRegion: "us" } });
    expect(put.status).toBe(403);
  });

  it("does not leak sovereign data across tenants", async () => {
    const orgB = await createOrganization({ name: "Globex", slug: "globex" });
    const a = await seedUser(orgA.id, "operator@acme.example", "operator");
    const b = await seedUser(orgB.id, "operator@globex.example", "operator");
    await api("PUT", "/sovereign/profile", { token: a.token, body: { residencyRegion: "eu-west" } });
    await api("POST", "/sovereign/processing", { token: a.token, body: { dataCategory: "evidence" } });

    const profB = await api("GET", "/sovereign/profile", { token: b.token });
    expect(profB.json.profile).toBeNull();
    const recB = await api("GET", "/sovereign/processing", { token: b.token });
    expect(recB.json.records.length).toBe(0);
  });
});
