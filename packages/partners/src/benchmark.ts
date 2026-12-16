/**
 * Anonymised portfolio benchmarking.
 *
 * Aggregates posture across a partner's linked customers WITHOUT identifying any
 * single customer. A minimum cohort threshold (anti-reidentification) means no
 * benchmark is produced for a handful of customers, and only customers who
 * consented to posture sharing (and are not separately governed) are counted.
 * The result carries no per-customer identifiers.
 */
import { type OrgId, type Principal, type TenantContext } from "@offensor/platform-core";
import { withTenant } from "@offensor/data";
import { listPartnerCustomers } from "./links.js";

type Ctx = TenantContext & { principal?: Principal };

/** Minimum cohort size before any aggregate is disclosed (anti-reidentification). */
export const MIN_COHORT = 3;

export interface PortfolioBenchmark {
  cohortSize: number;
  sufficient: boolean;
  minCohort: number;
  // Only present when sufficient. Aggregates only; no per-customer data.
  totalCurrentFindings?: number;
  averageFindingsPerCustomer?: number;
  bySeverity?: Record<string, number>;
  note: string;
}

export async function portfolioBenchmark(ctx: Ctx): Promise<PortfolioBenchmark> {
  const links = (await listPartnerCustomers(ctx)).filter(
    (l) => l.status === "active" && l.portfolioScopes.includes("posture"),
  );

  let counted = 0;
  let total = 0;
  const bySeverity: Record<string, number> = {};

  for (const link of links) {
    const ok = await withTenant({ orgId: link.customerOrgId as OrgId, ...(ctx.principal ? { principal: ctx.principal } : {}) }, async (db) => {
      // Skip separately-governed environments entirely.
      const rp = await db.maybeOne<{ deployment_model: string }>(
        `SELECT deployment_model FROM residency_profiles WHERE org_id = $1`, [link.customerOrgId]);
      if (rp && (rp.deployment_model === "air_gapped" || rp.deployment_model === "self_hosted")) return false;
      const rows = await db.query<{ severity: string; n: number }>(
        `SELECT severity, COUNT(*)::int AS n FROM evidence_records
         WHERE org_id = $1 AND is_current = true AND status IN ('open','in_progress')
         GROUP BY severity`, [link.customerOrgId]);
      for (const r of rows) { bySeverity[r.severity] = (bySeverity[r.severity] ?? 0) + r.n; total += r.n; }
      return true;
    });
    if (ok) counted += 1;
  }

  if (counted < MIN_COHORT) {
    return {
      cohortSize: counted,
      sufficient: false,
      minCohort: MIN_COHORT,
      note: `Benchmark withheld: at least ${MIN_COHORT} posture-consented customers are required to protect against re-identification (have ${counted}).`,
    };
  }

  return {
    cohortSize: counted,
    sufficient: true,
    minCohort: MIN_COHORT,
    totalCurrentFindings: total,
    averageFindingsPerCustomer: Math.round((total / counted) * 10) / 10,
    bySeverity,
    note: "Aggregated across posture-consented customers; no single customer is identifiable.",
  };
}
