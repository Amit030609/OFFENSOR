/**
 * Consolidated findings — a single, normalised list of the things across the
 * platform that may need attention. We consolidate the two product surfaces
 * that carry a real, record-level severity:
 *
 *   * Proof evidence (the evidence backbone — already the consolidation point
 *     for Engine, Arena, Elite and manual findings via its `source` field), and
 *   * DarkWatch exposure intelligence.
 *
 * Both are read with simple, read-only, RLS-scoped SELECTs. We do not invent a
 * severity for records that do not have one (e.g. compliance control coverage
 * is reported in the posture panels, not fabricated into severity-bearing
 * findings), and demonstration/simulated records keep their `simulated` flag.
 */

import { type TenantContext } from "@offensor/platform-core";
import { withTenant } from "@offensor/data";
import {
  type ConsolidatedFinding, type ConsolidatedFindingsResult, type FindingsFilter,
  type Severity, SEVERITIES,
} from "./types.js";

interface ProofRow {
  id: string; finding_id: string; source: string; severity: Severity;
  status: string; proven: boolean; finding_text: string; asset_id: string | null; created_at: string;
}
interface IntelRow {
  id: string; category: string; record_type: string; title: string; severity: Severity;
  verification: string; asset_ref: string | null; simulated: boolean; detected_at: string;
}

function proofStatus(status: string): ConsolidatedFinding["status"] {
  if (status === "fixed") return "resolved";
  if (status === "accepted") return "accepted";
  return "open";
}

function titleCase(s: string): string {
  return s.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

export async function consolidatedFindings(
  ctx: TenantContext,
  filter: FindingsFilter = {},
): Promise<ConsolidatedFindingsResult> {
  const includeSimulated = filter.includeSimulated !== false;
  const wantProof = !filter.product || filter.product === "proof";
  const wantDark = !filter.product || filter.product === "darkwatch";

  const [proofRows, intelRows] = await withTenant(ctx, async (db) => {
    const p = wantProof
      ? await db.query<ProofRow>(
          `SELECT id, finding_id, source, severity, status, proven, finding_text, asset_id, created_at
             FROM evidence_records WHERE org_id = $1 AND is_current = true
             ORDER BY created_at DESC`,
          [ctx.orgId],
        )
      : [];
    const i = wantDark
      ? await db.query<IntelRow>(
          `SELECT id, category, record_type, title, severity, verification, asset_ref, simulated, detected_at
             FROM darkwatch_intel WHERE org_id = $1
             ORDER BY detected_at DESC`,
          [ctx.orgId],
        )
      : [];
    return [p, i] as const;
  });

  let items: ConsolidatedFinding[] = [];

  for (const r of proofRows) {
    items.push({
      id: `proof:${r.id}`,
      product: "proof",
      sourceId: r.id,
      title: r.finding_text,
      severity: r.severity,
      status: proofStatus(r.status),
      proven: r.proven,
      kind: r.proven ? "Proven evidence" : `Evidence (${titleCase(r.source)})`,
      ...(r.asset_id ? { assetRef: r.asset_id } : {}),
      simulated: false,
      detectedAt: r.created_at,
      to: `#/proof/evidence/${r.id}`,
    });
  }

  for (const r of intelRows) {
    if (!includeSimulated && r.simulated) continue;
    items.push({
      id: `darkwatch:${r.id}`,
      product: "darkwatch",
      sourceId: r.id,
      title: r.title,
      severity: r.severity,
      status: r.verification === "confirmed" ? "open" : "open",
      proven: r.verification === "confirmed",
      kind: `${titleCase(r.category)} · ${titleCase(r.record_type)}`,
      ...(r.asset_ref ? { assetRef: r.asset_ref } : {}),
      simulated: r.simulated,
      detectedAt: r.detected_at,
      to: `#/darkwatch/intel`,
    });
  }

  // Filters (applied uniformly over the normalised shape).
  if (filter.severity) items = items.filter((f) => f.severity === filter.severity);
  if (filter.status) items = items.filter((f) => f.status === filter.status);

  // Order by severity (critical first) then recency.
  const sevRank = (s: Severity) => SEVERITIES.indexOf(s);
  items.sort((a, b) => sevRank(a.severity) - sevRank(b.severity) || (a.detectedAt < b.detectedAt ? 1 : -1));

  const total = items.length;
  if (filter.limit && filter.limit > 0) items = items.slice(0, filter.limit);

  const byProduct: Record<string, number> = {};
  const bySeverity: Record<string, number> = {};
  for (const f of items) {
    byProduct[f.product] = (byProduct[f.product] ?? 0) + 1;
    bySeverity[f.severity] = (bySeverity[f.severity] ?? 0) + 1;
  }

  return {
    items,
    total,
    byProduct,
    bySeverity,
    simulatedOnly: items.length > 0 && items.every((f) => f.simulated),
    generatedAt: new Date().toISOString(),
  };
}
