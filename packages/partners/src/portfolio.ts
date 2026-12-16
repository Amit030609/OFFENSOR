/**
 * Partner portfolio + delegated data access.
 *
 * Portfolio: aggregate, consent-scoped information about the partner's linked
 * customers. Each customer's data is read AS that customer (app.current_org =
 * customer), so RLS confines every read to the one authorized tenant, and only
 * the portfolio categories the customer consented to are returned. Each view is
 * audited in the customer's own append-only log.
 *
 * Delegated data access: reading actual customer tenant data (evidence) is
 * gated by authorizePartnerAccess and audited (success AND denial) in the
 * customer's tenant. No key material, signatures or secrets are ever returned.
 */
import { type OrgId, type Principal, type TenantContext, PermissionDeniedError, tenant } from "@offensor/platform-core";
import { withTenant } from "@offensor/data";
import { appendAuditIn } from "@offensor/audit";
import { listEvidence } from "@offensor/proof";
import { listPartnerCustomers, type PortfolioScope } from "./links.js";
import { authorizePartnerAccess } from "./authz.js";

type Ctx = TenantContext & { principal?: Principal };

export interface PortfolioEntry {
  customerOrgId: string;
  linkId: string;
  portfolioScopes: PortfolioScope[];
  identity?: { name: string; slug: string };
  accountStatus?: string;
  products?: string[];
  deployment?: { model: string; region: string | null; separatelyGoverned: boolean };
  posture?: { currentFindings: number; bySeverity: Record<string, number> };
  commercial?: { available: false; note: string };
}

const PRODUCT_PROBES: { product: string; sql: string }[] = [
  { product: "engine", sql: "SELECT 1 FROM authorization_scopes WHERE org_id = $1 LIMIT 1" },
  { product: "proof", sql: "SELECT 1 FROM evidence_records WHERE org_id = $1 LIMIT 1" },
  { product: "arena", sql: "SELECT 1 FROM arena_snapshots WHERE org_id = $1 LIMIT 1" },
  { product: "forecast", sql: "SELECT 1 FROM forecasts WHERE org_id = $1 LIMIT 1" },
  { product: "compliance", sql: "SELECT 1 FROM framework_adoptions WHERE org_id = $1 LIMIT 1" },
  { product: "trust", sql: "SELECT 1 FROM trust_profiles WHERE org_id = $1 LIMIT 1" },
  { product: "elite", sql: "SELECT 1 FROM engagements WHERE org_id = $1 LIMIT 1" },
  { product: "labs", sql: "SELECT 1 FROM lab_advisories WHERE org_id = $1 LIMIT 1" },
  { product: "sovereign", sql: "SELECT 1 FROM residency_profiles WHERE org_id = $1 LIMIT 1" },
];

/**
 * Build the partner's portfolio across its ACTIVE links. Every customer read is
 * RLS-scoped to that customer and limited to consented categories; a single
 * portfolio-view audit event is written per customer.
 */
export async function partnerPortfolio(ctx: Ctx): Promise<PortfolioEntry[]> {
  const links = (await listPartnerCustomers(ctx)).filter((l) => l.status === "active");
  const entries: PortfolioEntry[] = [];

  for (const link of links) {
    const scopes = link.portfolioScopes;
    const has = (s: PortfolioScope) => scopes.includes(s);
    // All reads for this customer happen in the customer's RLS context.
    const entry = await withTenant(
      { orgId: link.customerOrgId as OrgId, ...(ctx.principal ? { principal: ctx.principal } : {}) },
      async (db) => {
        const e: PortfolioEntry = { customerOrgId: link.customerOrgId, linkId: link.id, portfolioScopes: scopes };

        if (has("identity") || has("status")) {
          const org = await db.maybeOne<{ name: string; slug: string; status: string }>(
            `SELECT name, slug, status FROM organizations WHERE id = $1`, [link.customerOrgId]);
          if (org) {
            if (has("identity")) e.identity = { name: org.name, slug: org.slug };
            if (has("status")) e.accountStatus = org.status;
          }
        }

        // Deployment status honours the Sovereign boundary: separately-governed
        // environments are flagged and their detail withheld.
        let separatelyGoverned = false;
        if (has("deployment") || has("products") || has("posture")) {
          const rp = await db.maybeOne<{ deployment_model: string; residency_region: string | null }>(
            `SELECT deployment_model, residency_region FROM residency_profiles WHERE org_id = $1`, [link.customerOrgId]);
          separatelyGoverned = !!rp && (rp.deployment_model === "air_gapped" || rp.deployment_model === "self_hosted");
          if (has("deployment")) {
            e.deployment = rp
              ? { model: rp.deployment_model, region: separatelyGoverned ? null : rp.residency_region, separatelyGoverned }
              : { model: "shared_cloud", region: null, separatelyGoverned: false };
          }
        }

        if (has("products")) {
          const products: string[] = [];
          for (const probe of PRODUCT_PROBES) {
            const hit = await db.maybeOne<{ n: number }>(probe.sql.replace("SELECT 1", "SELECT 1 AS n"), [link.customerOrgId]);
            if (hit) products.push(probe.product);
          }
          e.products = products;
        }

        // Posture summary is AGGREGATE only (counts), never raw findings, and is
        // withheld for separately-governed environments.
        if (has("posture") && !separatelyGoverned) {
          const rows = await db.query<{ severity: string; n: number }>(
            `SELECT severity, COUNT(*)::int AS n FROM evidence_records
             WHERE org_id = $1 AND is_current = true AND status IN ('open','in_progress')
             GROUP BY severity`, [link.customerOrgId]);
          const bySeverity: Record<string, number> = {};
          let total = 0;
          for (const r of rows) { bySeverity[r.severity] = r.n; total += r.n; }
          e.posture = { currentFindings: total, bySeverity };
        }

        if (has("commercial")) {
          e.commercial = { available: false, note: "Commercial/billing data is not yet provisioned (pending billing system)." };
        }

        await appendAuditIn(db, {
          actor: ctx.principal ?? { label: "partner" },
          action: "partners.portfolio.view",
          resourceType: "organization",
          resourceId: link.customerOrgId,
          outcome: "success",
          metadata: { partnerOrgId: ctx.orgId, scopes },
        });
        return e;
      },
    );
    entries.push(entry);
  }
  return entries;
}

/** A partner-safe evidence projection: never exposes signatures, keys or roots. */
export interface PartnerEvidenceView {
  id: string;
  findingId: string;
  severity: string;
  status: string;
  proven: boolean;
  source: string;
  classification: string;
  finding: string;
  issued: string | null;
  createdAt: string;
}

export interface DelegatedEvidenceResult {
  customerOrgId: string;
  delegationId: string;
  items: PartnerEvidenceView[];
  total: number;
}

/**
 * Delegated read of a customer's evidence. Requires an active link AND an active
 * delegation for product 'proof' with the 'read' action. Audits success and
 * denial in the customer's tenant. Returns summaries with no key material.
 */
export async function accessCustomerEvidence(
  ctx: Ctx,
  opts: { customerOrgId: string; findingId?: string },
): Promise<DelegatedEvidenceResult> {
  const partnerUserId = ctx.principal ? String(ctx.principal.id) : undefined;
  try {
    const grant = await authorizePartnerAccess({
      partnerOrgId: ctx.orgId as OrgId,
      ...(partnerUserId ? { partnerUserId } : {}),
      customerOrgId: opts.customerOrgId,
      product: "proof",
      ...(opts.findingId ? { resourceId: opts.findingId } : {}),
      action: "read",
    });

    const page = await listEvidence(
      tenant(opts.customerOrgId as OrgId),
      opts.findingId ? { findingId: opts.findingId } : {},
    );
    const items: PartnerEvidenceView[] = page.items.map((ev) => ({
      id: ev.id,
      findingId: ev.findingId,
      severity: ev.severity,
      status: ev.status,
      proven: ev.proven,
      source: ev.source,
      classification: ev.classification,
      finding: ev.findingText,
      issued: ev.issued,
      createdAt: ev.createdAt,
    }));

    await withTenant({ orgId: opts.customerOrgId as OrgId, ...(ctx.principal ? { principal: ctx.principal } : {}) }, async (db) => {
      await appendAuditIn(db, {
        actor: ctx.principal ?? { label: "partner" },
        action: "partners.data.access",
        resourceType: "evidence",
        resourceId: opts.findingId ?? "*",
        outcome: "success",
        metadata: { partnerOrgId: ctx.orgId, delegationId: grant.delegationId, count: items.length },
      });
    });

    return { customerOrgId: opts.customerOrgId, delegationId: grant.delegationId, items, total: page.total };
  } catch (err) {
    if (err instanceof PermissionDeniedError) {
      // Best-effort: record the denied cross-tenant attempt in the customer log.
      try {
        await withTenant({ orgId: opts.customerOrgId as OrgId, ...(ctx.principal ? { principal: ctx.principal } : {}) }, async (db) => {
          await appendAuditIn(db, {
            actor: ctx.principal ?? { label: "partner" },
            action: "partners.data.denied",
            resourceType: "evidence",
            resourceId: opts.findingId ?? "*",
            outcome: "deny",
            metadata: { partnerOrgId: ctx.orgId, reason: err.message },
          });
        });
      } catch { /* never let audit failure mask the denial */ }
    }
    throw err;
  }
}
