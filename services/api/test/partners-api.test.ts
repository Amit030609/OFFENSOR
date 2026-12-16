/**
 * Partners API security tests — the mandatory matrix enforced through the HTTP
 * gateway (auth + RBAC + the cross-tenant delegation layer end to end).
 */

import { describe, it, expect, beforeEach, afterAll, beforeAll } from "vitest";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { createHash } from "node:crypto";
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
  const res = await fetch(`${base}${path}`, { method, headers, body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined });
  const json = res.status === 204 ? null : await res.json().catch(() => null);
  return { status: res.status, json: json as any };
}

async function seedUser(orgId: OrgId, email: string, role: Parameters<typeof addMembership>[2]) {
  const u = await registerUser({ email, displayName: email, password: "a-strong-password" });
  await addMembership(tenant(orgId), u.id, role);
  const res = await api("POST", "/auth/login", { body: { email, password: "a-strong-password" } });
  return { user: u, token: res.json.token as string };
}

async function seedEvidence(orgId: OrgId) {
  await ingestEvidence(tenant(orgId), {
    source: "manual", classification: "confidential",
    record: {
      id: "FND-API-1", asset: "https://api.customer.example",
      finding: "Debug endpoint exposed", severity: "high", status: "open", proven: true,
      issued: new Date().toISOString(),
      evidence: [{ kind: "request", sha256: createHash("sha256").update("r").digest("hex") }],
    },
  });
}

let partnerA: Awaited<ReturnType<typeof createOrganization>>;
let partnerB: Awaited<ReturnType<typeof createOrganization>>;
let customer: Awaited<ReturnType<typeof createOrganization>>;

beforeEach(async () => {
  await resetDb();
  partnerA = await createOrganization({ name: "Aegis", slug: "aegis" });
  partnerB = await createOrganization({ name: "Rival", slug: "rival" });
  customer = await createOrganization({ name: "Meridian", slug: "meridian" });
});

async function linkAndApprove(partnerToken: string, customerToken: string, customerOrgId: string, scopes?: string[]) {
  const req = await api("POST", "/partners/links", { token: partnerToken, body: { customerOrgId } });
  const linkId = req.json.link.id;
  await api("POST", `/partners/incoming/${linkId}/approve`, { token: customerToken, body: scopes ? { portfolioScopes: scopes } : {} });
  return linkId;
}

describe("Partners API — security matrix", () => {
  it("partner cannot read an UNLINKED customer's evidence", async () => {
    await seedEvidence(customer.id);
    const pa = await seedUser(partnerA.id, "op@aegis.example", "operator");
    const r = await api("GET", `/partners/customers/${customer.id}/evidence`, { token: pa.token });
    expect(r.status).toBe(403);
  });

  it("partner cannot read evidence when linked but NOT delegated", async () => {
    await seedEvidence(customer.id);
    const pa = await seedUser(partnerA.id, "op@aegis.example", "operator");
    const cu = await seedUser(customer.id, "admin@meridian.example", "admin");
    await linkAndApprove(pa.token, cu.token, customer.id, ["identity"]);
    const r = await api("GET", `/partners/customers/${customer.id}/evidence`, { token: pa.token });
    expect(r.status).toBe(403);
  });

  it("partner CAN read evidence after the customer grants a read delegation", async () => {
    await seedEvidence(customer.id);
    const pa = await seedUser(partnerA.id, "op@aegis.example", "operator");
    const cu = await seedUser(customer.id, "admin@meridian.example", "admin");
    await linkAndApprove(pa.token, cu.token, customer.id);
    const grant = await api("POST", "/partners/granted", { token: cu.token, body: { partnerOrgId: partnerA.id, product: "proof", actions: ["read"] } });
    expect(grant.status).toBe(201);
    const r = await api("GET", `/partners/customers/${customer.id}/evidence`, { token: pa.token });
    expect(r.status).toBe(200);
    expect(r.json.result.items.length).toBe(1);
    expect(r.json.result.items[0].finding).toMatch(/debug endpoint/i);
  });

  it("partner A cannot see partner B's customers in portfolio", async () => {
    const pa = await seedUser(partnerA.id, "op@aegis.example", "operator");
    const pb = await seedUser(partnerB.id, "op@rival.example", "operator");
    const cu = await seedUser(customer.id, "admin@meridian.example", "admin");
    await linkAndApprove(pb.token, cu.token, customer.id); // B links the customer
    const aPortfolio = await api("GET", "/partners/portfolio", { token: pa.token });
    expect(aPortfolio.status).toBe(200);
    expect(aPortfolio.json.portfolio.length).toBe(0); // A sees nothing
  });

  it("revoking a delegation immediately blocks the next read", async () => {
    await seedEvidence(customer.id);
    const pa = await seedUser(partnerA.id, "op@aegis.example", "operator");
    const cu = await seedUser(customer.id, "admin@meridian.example", "admin");
    await linkAndApprove(pa.token, cu.token, customer.id);
    const grant = await api("POST", "/partners/granted", { token: cu.token, body: { partnerOrgId: partnerA.id, product: "proof", actions: ["read"] } });
    expect((await api("GET", `/partners/customers/${customer.id}/evidence`, { token: pa.token })).status).toBe(200);
    await api("POST", `/partners/granted/${grant.json.delegation.id}/revoke`, { token: cu.token });
    expect((await api("GET", `/partners/customers/${customer.id}/evidence`, { token: pa.token })).status).toBe(403);
  });

  it("an operator cannot GRANT a delegation (high-impact needs admin/manage)", async () => {
    const pa = await seedUser(partnerA.id, "op@aegis.example", "operator");
    const cuOp = await seedUser(customer.id, "op@meridian.example", "operator");
    const cuAdmin = await seedUser(customer.id, "admin@meridian.example", "admin");
    await linkAndApprove(pa.token, cuAdmin.token, customer.id);
    const grant = await api("POST", "/partners/granted", { token: cuOp.token, body: { partnerOrgId: partnerA.id, product: "proof", actions: ["read"] } });
    expect(grant.status).toBe(403);
  });

  it("the customer sees partner access in its immutable access history", async () => {
    await seedEvidence(customer.id);
    const pa = await seedUser(partnerA.id, "op@aegis.example", "operator");
    const cu = await seedUser(customer.id, "admin@meridian.example", "admin");
    await linkAndApprove(pa.token, cu.token, customer.id);
    await api("POST", "/partners/granted", { token: cu.token, body: { partnerOrgId: partnerA.id, product: "proof", actions: ["read"] } });
    await api("GET", `/partners/customers/${customer.id}/evidence`, { token: pa.token });
    const hist = await api("GET", "/partners/access-history", { token: cu.token });
    expect(hist.status).toBe(200);
    const actions = hist.json.history.map((h: any) => h.action);
    expect(actions).toContain("partners.data.access");
    expect(actions).toContain("partners.delegation.grant");
  });

  it("a viewer cannot request a partner link (needs create)", async () => {
    const v = await seedUser(partnerA.id, "viewer@aegis.example", "viewer");
    const r = await api("POST", "/partners/links", { token: v.token, body: { customerOrgId: customer.id } });
    expect(r.status).toBe(403);
  });
});
