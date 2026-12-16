/**
 * Tenant-level Offensor Score over stored evidence.
 *
 * Thin orchestration around the reference `offensorScore` model in
 * evidence-schema: it selects the tenant's CURRENT evidence versions (optionally
 * filtered) and computes the transparent, documented posture score from the
 * signed records. The score is always traceable to the exact findings that
 * produced it (see `contributing`).
 *
 * Honesty: this is Offensor's open reference model, not an industry standard or
 * certification (see score.ts in evidence-schema). The `evidenceCoverage`
 * component travels with the score so a high number backed by thin evidence is
 * never presented as more than it is.
 */

import type { TenantContext } from "@offensor/platform-core";
import { withTenant } from "@offensor/data";
import { offensorScore, type EvidenceRecord, type ScoreComponents } from "@offensor/evidence-schema";
import type { EvidenceFilter } from "./repository.js";

export interface ProofScore extends ScoreComponents {
  generatedAt: string;
  /** Ids of the current evidence records that fed the score. */
  contributing: string[];
}

/**
 * Compute the Offensor Score over current evidence. Only `source`, `severity`,
 * `status`, `assetId` and `classification` filters apply (scoring is always over
 * current versions).
 */
export async function proofScore(
  ctx: TenantContext,
  filter: Pick<EvidenceFilter, "source" | "severity" | "status" | "assetId" | "classification"> = {},
): Promise<ProofScore> {
  const { records, ids } = await withTenant(ctx, async (db) => {
    const clauses: string[] = ["org_id = $1", "is_current = true"];
    const params: unknown[] = [ctx.orgId];
    const add = (col: string, val: unknown) => {
      params.push(val);
      clauses.push(`${col} = $${params.length}`);
    };
    if (filter.source) add("source", filter.source);
    if (filter.severity) add("severity", filter.severity);
    if (filter.status) add("status", filter.status);
    if (filter.assetId) add("asset_id", filter.assetId);
    if (filter.classification) add("classification", filter.classification);

    const rows = await db.query<{ id: string; record: EvidenceRecord }>(
      `SELECT id, record FROM evidence_records WHERE ${clauses.join(" AND ")}`,
      params,
    );
    return { records: rows.map((r) => r.record), ids: rows.map((r) => r.id) };
  });

  return {
    ...offensorScore(records),
    generatedAt: new Date().toISOString(),
    contributing: ids,
  };
}
