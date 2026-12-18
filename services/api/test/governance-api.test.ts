/**
 * End-to-end API tests for data governance (M8.6-C).
 *
 * Covers: the inventory surface; retention policy configuration + enforcement
 * over HTTP; the RBAC boundary (viewer reads; admin manages retention; tenant
 * ERASURE is owner-only); tenant isolation; and the verified-erasure path
 * including its confirmation guard and durable ledger.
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

async function seedEvent(orgId: OrgId, ageDays: number, id: string) {
  const occurred = new Date(Date.now() - ageDays * 86_400_000).toISOString();
  await withAdmin(async (db) => {
    await db.query("SELECT set_config('app.current_org', $1, true)", [orgId]);
    await db.query(
      `INSERT INTO domain_events (id, org_id, type, payload, occurred_at) VALUES ($1,$2,'t','{}'::jsonb,$3)`,
      [id, orgId, occurred],
    );
  });
}

beforeEach(resetDb);

describe("GET /governance/inventory", () => {
  it("returns the data map to any member, denies anonymous", async () => {
    const org = await createOrganization({ name: "Acme", slug: "acme" });
    const viewer = await seedUser(org.id, "viewer@acme.test", "viewer");

    const anon = await api("GET", "/governance/inventory");
    expect(anon.status).toBe(401);

    const res = await api("GET", "/governance/inventory", { token: viewer.token });
    expect(res.status).toBe(200);
    expect(res.json.summary.tenantTables).toBeGreaterThan(40);
    expect(Array.isArray(res.json.categories)).toBe(true);
    const audit = res.json.categories.find((c: any) => c.table === "audit_log");
    expect(audit.appendOnly).toBe(true);
  });
});

describe("retention configuration + enforcement over HTTP", () => {
  it("admin sets a policy; viewer cannot", async () => {
    const org = await createOrganization({ name: "Acme", slug: "acme" });
    const admin = await seedUser(org.id, "admin@acme.test", "admin");
    const viewer = await seedUser(org.id, "viewer@acme.test", "viewer");

    const denied = await api("PUT", "/governance/retention", {
      token: viewer.token, body: { category: "domain_events", retentionDays: 30 },
    });
    expect(denied.status).toBe(403);

    const ok = await api("PUT", "/governance/retention", {
      token: admin.token, body: { category: "domain_events", retentionDays: 30 },
    });
    expect(ok.status).toBe(200);
    expect(ok.json.policy.retentionDays).toBe(30);

    const list = await api("GET", "/governance/retention", { token: viewer.token });
    expect(list.status).toBe(200);
    expect(list.json.policies).toHaveLength(1);
    expect(list.json.catalogue.map((c: any) => c.category)).toContain("domain_events");
  });

  it("rejects a non-eligible category with 400", async () => {
    const org = await createOrganization({ name: "Acme", slug: "acme" });
    const admin = await seedUser(org.id, "admin@acme.test", "admin");
    const res = await api("PUT", "/governance/retention", {
      token: admin.token, body: { category: "audit_log", retentionDays: 30 },
    });
    expect(res.status).toBe(400);
  });

  it("enforce deletes aged rows; dryRun does not", async () => {
    const org = await createOrganization({ name: "Acme", slug: "acme" });
    const admin = await seedUser(org.id, "admin@acme.test", "admin");
    await seedEvent(org.id, 100, "old1");
    await seedEvent(org.id, 100, "old2");
    await seedEvent(org.id, 2, "new1");
    await api("PUT", "/governance/retention", {
      token: admin.token, body: { category: "domain_events", retentionDays: 30 },
    });

    const dry = await api("POST", "/governance/retention/enforce?dryRun=true", { token: admin.token });
    expect(dry.status).toBe(200);
    expect(dry.json.run.totalRows).toBe(2);

    const real = await api("POST", "/governance/retention/enforce", { token: admin.token });
    expect(real.json.run.totalRows).toBe(2);

    // second real run finds nothing left to delete
    const again = await api("POST", "/governance/retention/enforce", { token: admin.token });
    expect(again.json.run.totalRows).toBe(0);
  });
});

describe("tenant erasure over HTTP", () => {
  it("is owner-only: admin is denied", async () => {
    const org = await createOrganization({ name: "Acme", slug: "acme" });
    const admin = await seedUser(org.id, "admin@acme.test", "admin");
    const res = await api("POST", "/governance/erasure", {
      token: admin.token, body: { confirmOrgId: org.id },
    });
    expect(res.status).toBe(403);
  });

  it("requires a matching confirmOrgId", async () => {
    const org = await createOrganization({ name: "Acme", slug: "acme" });
    const owner = await seedUser(org.id, "owner@acme.test", "owner");
    const res = await api("POST", "/governance/erasure", {
      token: owner.token, body: { confirmOrgId: "org_WRONG" },
    });
    expect(res.status).toBe(400);
  });

  it("owner can plan and then erase, leaving zero residual + a ledger entry", async () => {
    const org = await createOrganization({ name: "Acme", slug: "acme" });
    const owner = await seedUser(org.id, "owner@acme.test", "owner");
    await seedEvent(org.id, 1, "e1");

    const plan = await api("GET", "/governance/erasure/plan", { token: owner.token });
    expect(plan.status).toBe(200);
    expect(plan.json.plan.totalRows).toBeGreaterThanOrEqual(1);

    const erase = await api("POST", "/governance/erasure", {
      token: owner.token, body: { confirmOrgId: org.id, reason: "offboarding" },
    });
    expect(erase.status).toBe(200);
    expect(erase.json.result.verified).toBe(true);
    expect(erase.json.result.residual).toHaveLength(0);

    // The org is gone; the session no longer authenticates.
    const after = await api("GET", "/governance/inventory", { token: owner.token });
    expect(after.status).toBe(401);

    // The ledger survives (read it as owner-role at the data layer).
    const ledger = await withAdmin((db) =>
      db.query<{ n: number }>(`SELECT count(*)::int AS n FROM erasure_log WHERE org_id=$1`, [org.id]),
    );
    expect(ledger[0]!.n).toBe(1);
  });

  it("isolates tenants: erasing one leaves the other intact", async () => {
    const a = await createOrganization({ name: "Alpha", slug: "alpha" });
    const b = await createOrganization({ name: "Bravo", slug: "bravo" });
    const ownerA = await seedUser(a.id, "owner@alpha.test", "owner");
    const viewerB = await seedUser(b.id, "viewer@bravo.test", "viewer");
    await seedEvent(b.id, 1, "b1");

    await api("POST", "/governance/erasure", { token: ownerA.token, body: { confirmOrgId: a.id } });

    const stillThere = await api("GET", "/governance/inventory", { token: viewerB.token });
    expect(stillThere.status).toBe(200);
    const events = await withAdmin(async (db) => {
      await db.query("SELECT set_config('app.current_org', $1, true)", [b.id]);
      return db.query<{ n: number }>(`SELECT count(*)::int AS n FROM domain_events WHERE org_id=$1`, [b.id]);
    });
    expect(events[0]!.n).toBe(1);
  });
});
