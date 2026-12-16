/**
 * Partners security & behaviour tests.
 *
 * Covers the MANDATORY security matrix:
 *  - Partner A cannot access Partner B's customers.
 *  - Partner cannot access an unlinked customer tenant.
 *  - Partner cannot read customer evidence without explicit delegation.
 *  - Partner cannot write with read-only permissions.
 *  - Partner cannot escalate via tenant/resource/param manipulation.
 *  - Revoked permissions immediately prevent subsequent access.
 *  - Expired delegation is denied.
 *  - Cross-tenant access is fully auditable.
 *  - Existing customer-to-customer RLS isolation remains intact.
 */
import { describe, it, expect, beforeEach, afterAll } from "vitest";
import { createHash } from "node:crypto";
import { resetDb, makeOrg } from "./helpers.js";
import { tenant, type OrgId, type Principal, PermissionDeniedError } from "@offensor/platform-core";
import { closeAllPools, withTenant, withAdmin } from "@offensor/data";
import { ingestEvidence } from "@offensor/proof";
import {
  requestPartnerLink, approvePartnerLink, revokePartnerLink,
  listPartnerCustomers, listCustomerPartners,
  grantDelegation, revokeDelegation, listDelegationsByCustomer,
  authorizePartnerAccess, partnerLinkActive,
  partnerPortfolio, accessCustomerEvidence,
} from "../src/index.js";

function principal(id: string): Principal { return { kind: "user", id, label: `${id}@example.com` }; }
function pctx(orgId: OrgId, p = "usr_PARTNER00000000000000001") { return { ...tenant(orgId), principal: principal(p) }; }
function cctx(orgId: OrgId, p = "usr_CUSTOMER0000000000000001") { return { ...tenant(orgId), principal: principal(p) }; }

let partnerA: Awaited<ReturnType<typeof makeOrg>>;
let partnerB: Awaited<ReturnType<typeof makeOrg>>;
let customer: Awaited<ReturnType<typeof makeOrg>>;
let other: Awaited<ReturnType<typeof makeOrg>>;

async function seedCustomerEvidence(orgId: OrgId) {
  await ingestEvidence(tenant(orgId), {
    source: "manual",
    classification: "confidential",
    record: {
      id: "FND-001", asset: "https://app.customer.example",
      finding: "Exposed admin endpoint", severity: "high", status: "open", proven: true,
      issued: new Date().toISOString(),
      evidence: [{ kind: "request", sha256: createHash("sha256").update("req").digest("hex") }],
    },
  });
}

beforeEach(async () => {
  await resetDb();
  partnerA = await makeOrg("Aegis MSSP", "aegis");
  partnerB = await makeOrg("Rival MSSP", "rival");
  customer = await makeOrg("Meridian", "meridian");
  other = await makeOrg("Northwind", "northwind");
});
afterAll(async () => { await closeAllPools(); });

async function link(partner: OrgId, cust: OrgId, scopes?: any) {
  const l = await requestPartnerLink(pctx(partner), cust);
  return approvePartnerLink(cctx(cust), l.id, scopes);
}

describe("link lifecycle & isolation", () => {
  it("partner A cannot see partner B's customers", async () => {
    await link(partnerA.id, customer.id);
    await link(partnerB.id, other.id);
    const aCustomers = await listPartnerCustomers(pctx(partnerA.id));
    const bCustomers = await listPartnerCustomers(pctx(partnerB.id));
    expect(aCustomers.map((l) => l.customerOrgId)).toEqual([customer.id]);
    expect(bCustomers.map((l) => l.customerOrgId)).toEqual([other.id]);
    // A has no visibility of B's link at all.
    expect(aCustomers.find((l) => l.customerOrgId === other.id)).toBeUndefined();
  });

  it("only the customer can approve a pending link", async () => {
    const l = await requestPartnerLink(pctx(partnerA.id), customer.id);
    // Partner trying to approve its own request is denied.
    await expect(approvePartnerLink(pctx(partnerA.id), l.id)).rejects.toBeInstanceOf(PermissionDeniedError);
    const ok = await approvePartnerLink(cctx(customer.id), l.id);
    expect(ok.status).toBe("active");
  });

  it("customer sees its linked partners", async () => {
    await link(partnerA.id, customer.id);
    const partners = await listCustomerPartners(cctx(customer.id));
    expect(partners.map((l) => l.partnerOrgId)).toEqual([partnerA.id]);
  });
});

describe("delegation-gated data access", () => {
  it("partner cannot read evidence of an UNLINKED customer", async () => {
    await seedCustomerEvidence(customer.id);
    await expect(accessCustomerEvidence(pctx(partnerA.id), { customerOrgId: customer.id }))
      .rejects.toThrow(/no active partner link/i);
  });

  it("partner cannot read evidence WITHOUT a delegation, even when linked", async () => {
    await seedCustomerEvidence(customer.id);
    await link(partnerA.id, customer.id, ["identity", "posture"]);
    await expect(accessCustomerEvidence(pctx(partnerA.id), { customerOrgId: customer.id }))
      .rejects.toThrow(/no active delegation/i);
  });

  it("partner CAN read evidence with an explicit read delegation", async () => {
    await seedCustomerEvidence(customer.id);
    await link(partnerA.id, customer.id);
    await grantDelegation(cctx(customer.id), { partnerOrgId: partnerA.id, product: "proof", actions: ["read"] });
    const res = await accessCustomerEvidence(pctx(partnerA.id), { customerOrgId: customer.id });
    expect(res.items.length).toBe(1);
    expect(res.items[0]!.finding).toMatch(/admin endpoint/i);
    // Partner-safe projection must not leak key material.
    expect(Object.keys(res.items[0]!)).not.toContain("signature");
    expect(Object.keys(res.items[0]!)).not.toContain("keyId");
  });

  it("A read delegation does NOT authorize a write (read/write separated)", async () => {
    await link(partnerA.id, customer.id);
    await grantDelegation(cctx(customer.id), { partnerOrgId: partnerA.id, product: "proof", actions: ["read"] });
    await expect(authorizePartnerAccess({
      partnerOrgId: partnerA.id, customerOrgId: customer.id, product: "proof", action: "write",
    })).rejects.toThrow(/no active delegation/i);
    // but read is allowed
    await expect(authorizePartnerAccess({
      partnerOrgId: partnerA.id, customerOrgId: customer.id, product: "proof", action: "read",
    })).resolves.toBeTruthy();
  });

  it("cannot escalate by pointing at a different (unlinked) customer id", async () => {
    await link(partnerA.id, customer.id);
    await grantDelegation(cctx(customer.id), { partnerOrgId: partnerA.id, product: "*", actions: ["read", "write"] });
    // Even with a wildcard delegation for `customer`, partner A cannot pivot to `other`.
    await expect(authorizePartnerAccess({
      partnerOrgId: partnerA.id, customerOrgId: other.id, product: "proof", action: "read",
    })).rejects.toThrow(/no active partner link/i);
  });

  it("resource-scoped delegation does not authorize other resources", async () => {
    await link(partnerA.id, customer.id);
    await grantDelegation(cctx(customer.id), { partnerOrgId: partnerA.id, product: "proof", resourceId: "FND-001", actions: ["read"] });
    await expect(authorizePartnerAccess({
      partnerOrgId: partnerA.id, customerOrgId: customer.id, product: "proof", resourceId: "FND-999", action: "read",
    })).rejects.toThrow(/no active delegation/i);
    await expect(authorizePartnerAccess({
      partnerOrgId: partnerA.id, customerOrgId: customer.id, product: "proof", resourceId: "FND-001", action: "read",
    })).resolves.toBeTruthy();
  });

  it("user-scoped delegation only authorizes that partner user", async () => {
    await link(partnerA.id, customer.id);
    await grantDelegation(cctx(customer.id), { partnerOrgId: partnerA.id, partnerUserId: "usr_ALICE000000000000000001", product: "proof", actions: ["read"] });
    await expect(authorizePartnerAccess({
      partnerOrgId: partnerA.id, partnerUserId: "usr_MALLORY0000000000000001", customerOrgId: customer.id, product: "proof", action: "read",
    })).rejects.toThrow(/no active delegation/i);
    await expect(authorizePartnerAccess({
      partnerOrgId: partnerA.id, partnerUserId: "usr_ALICE000000000000000001", customerOrgId: customer.id, product: "proof", action: "read",
    })).resolves.toBeTruthy();
  });
});

describe("revocation & expiry", () => {
  it("revoking a delegation immediately denies subsequent access", async () => {
    await seedCustomerEvidence(customer.id);
    await link(partnerA.id, customer.id);
    const d = await grantDelegation(cctx(customer.id), { partnerOrgId: partnerA.id, product: "proof", actions: ["read"] });
    await accessCustomerEvidence(pctx(partnerA.id), { customerOrgId: customer.id }); // works
    await revokeDelegation(cctx(customer.id), d.id);
    await expect(accessCustomerEvidence(pctx(partnerA.id), { customerOrgId: customer.id }))
      .rejects.toThrow(/no active delegation/i);
  });

  it("revoking the LINK denies access even if a delegation remains", async () => {
    await link(partnerA.id, customer.id);
    await grantDelegation(cctx(customer.id), { partnerOrgId: partnerA.id, product: "proof", actions: ["read"] });
    const links = await listPartnerCustomers(pctx(partnerA.id));
    await revokePartnerLink(cctx(customer.id), links[0]!.id);
    expect(await partnerLinkActive(partnerA.id, customer.id)).toBe(false);
    await expect(authorizePartnerAccess({
      partnerOrgId: partnerA.id, customerOrgId: customer.id, product: "proof", action: "read",
    })).rejects.toThrow(/no active partner link/i);
  });

  it("an expired delegation is denied", async () => {
    await link(partnerA.id, customer.id);
    // Grant then force-expire it directly in the customer tenant (simulates clock passing).
    const d = await grantDelegation(cctx(customer.id), { partnerOrgId: partnerA.id, product: "proof", actions: ["read"] });
    await withTenant(cctx(customer.id), (db) =>
      db.query(`UPDATE access_delegations SET expires_at = now() - interval '1 hour' WHERE id = $1`, [d.id]));
    await expect(authorizePartnerAccess({
      partnerOrgId: partnerA.id, customerOrgId: customer.id, product: "proof", action: "read",
    })).rejects.toThrow(/no active delegation/i);
  });
});

describe("portfolio consent scoping & Sovereign boundary", () => {
  it("portfolio exposes only consented categories and audits each view", async () => {
    await seedCustomerEvidence(customer.id);
    await link(partnerA.id, customer.id, ["identity", "status"]); // no posture consent
    const portfolio = await partnerPortfolio(pctx(partnerA.id));
    expect(portfolio.length).toBe(1);
    expect(portfolio[0]!.identity?.name).toBe("Meridian");
    expect(portfolio[0]!.accountStatus).toBe("active");
    expect(portfolio[0]!.posture).toBeUndefined(); // not consented
    // The portfolio view is audited in the customer's tenant.
    const audit = await withTenant(tenant(customer.id), (db) =>
      db.query<{ action: string }>(`SELECT action FROM audit_log WHERE action = 'partners.portfolio.view'`));
    expect(audit.length).toBeGreaterThanOrEqual(1);
  });

  it("posture is shown only when consented, as aggregate counts", async () => {
    await seedCustomerEvidence(customer.id);
    await link(partnerA.id, customer.id, ["identity", "posture"]);
    const portfolio = await partnerPortfolio(pctx(partnerA.id));
    expect(portfolio[0]!.posture?.currentFindings).toBe(1);
    expect(portfolio[0]!.posture?.bySeverity.high).toBe(1);
  });

  it("a separately-governed (air-gapped) customer blocks delegated data access", async () => {
    await seedCustomerEvidence(customer.id);
    await link(partnerA.id, customer.id);
    await grantDelegation(cctx(customer.id), { partnerOrgId: partnerA.id, product: "proof", actions: ["read"] });
    // Mark the customer air-gapped.
    await withTenant(cctx(customer.id), (db) =>
      db.query(`INSERT INTO residency_profiles (org_id, deployment_model) VALUES ($1,'air_gapped')
                ON CONFLICT (org_id) DO UPDATE SET deployment_model = 'air_gapped'`, [customer.id]));
    await expect(accessCustomerEvidence(pctx(partnerA.id), { customerOrgId: customer.id }))
      .rejects.toThrow(/separately-governed/i);
  });
});

describe("auditability & cross-tenant isolation integrity", () => {
  it("records a denied cross-tenant attempt in the customer's audit log", async () => {
    await seedCustomerEvidence(customer.id);
    await link(partnerA.id, customer.id, ["identity"]); // no delegation
    await expect(accessCustomerEvidence(pctx(partnerA.id), { customerOrgId: customer.id })).rejects.toThrow();
    const denied = await withTenant(tenant(customer.id), (db) =>
      db.query<{ action: string; outcome: string }>(
        `SELECT action, outcome FROM audit_log WHERE action = 'partners.data.denied'`));
    expect(denied.length).toBe(1);
    expect(denied[0]!.outcome).toBe("deny");
  });

  it("partner links do not leak customer evidence to the partner tenant (RLS intact)", async () => {
    await seedCustomerEvidence(customer.id);
    await link(partnerA.id, customer.id);
    await grantDelegation(cctx(customer.id), { partnerOrgId: partnerA.id, product: "proof", actions: ["read"] });
    // In the PARTNER's own tenant, the customer's evidence rows are invisible.
    const leak = await withTenant(tenant(partnerA.id), (db) =>
      db.query<{ n: number }>(`SELECT COUNT(*)::int AS n FROM evidence_records`));
    expect(leak[0]!.n).toBe(0);
  });

  it("customer-to-customer RLS isolation remains intact", async () => {
    await seedCustomerEvidence(customer.id);
    const seen = await withTenant(tenant(other.id), (db) =>
      db.query<{ n: number }>(`SELECT COUNT(*)::int AS n FROM evidence_records`));
    expect(seen[0]!.n).toBe(0);
  });
});
