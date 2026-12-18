/**
 * Report generation: render a gathered dataset into a provenanced artefact,
 * persist the run to the ledger, and audit it — one atomic tenant transaction.
 *
 * The caller (the API layer) gathers rows from the owning product's real read
 * model and passes them in. This module owns everything downstream: provenance,
 * rendering, the integrity hash and the durable record.
 */

import { type TenantContext, type Principal, systemClock, type Clock } from "@offensor/platform-core";
import { withTenant } from "@offensor/data";
import { appendAuditIn } from "@offensor/audit";
import type { ReportDef } from "./catalogue.js";
import { toCsv, toHtml, contentHash, type Provenance } from "./provenance.js";
import { recordReportRunIn, type ReportRun } from "./runs.js";

export type ReportFormat = "csv" | "html";

export interface GenerateInput {
  def: ReportDef;
  rows: Record<string, unknown>[];
  format: ReportFormat;
  /** True when every row is demonstration/simulated data (surfaced in the header). */
  simulatedOnly?: boolean;
  /** The filters applied, recorded with the run for provenance. */
  params?: Record<string, unknown>;
  orgLabel?: string | null;
  actor?: Principal;
  clock?: Clock;
}

export interface GeneratedReport {
  content: string;
  mediaType: string;
  filename: string;
  run: ReportRun;
  provenance: Provenance;
}

export async function generateReport(ctx: TenantContext, input: GenerateInput): Promise<GeneratedReport> {
  const clock = input.clock ?? systemClock;
  const { def, rows, format } = input;
  const generatedAt = clock.nowISO();
  const generatedBy = input.actor?.label ?? "system";

  const provenance: Provenance = {
    orgId: ctx.orgId,
    orgLabel: input.orgLabel ?? null,
    reportKey: def.key,
    reportTitle: def.title,
    source: def.source,
    classification: def.classification,
    generatedBy,
    generatedAt,
    rowCount: rows.length,
    ...(input.simulatedOnly ? { simulatedOnly: true } : {}),
  };

  // The integrity hash is computed over the DATA (stable CSV of the rows), so a
  // CSV and an HTML export of the same dataset share one verifiable hash and the
  // timestamped presentation never changes it.
  const canonical = toCsv(def.columns, rows);
  const hash = contentHash(canonical);

  const content = format === "csv" ? canonical : toHtml(provenance, def.columns, rows);
  const mediaType = format === "csv" ? "text/csv; charset=utf-8" : "text/html; charset=utf-8";
  const filename = `${def.key}_${generatedAt.slice(0, 10)}.${format}`;

  const run = await withTenant({ ...ctx }, async (db) => {
    const r = await recordReportRunIn(db, {
      reportKey: def.key,
      format,
      classification: def.classification,
      rowCount: rows.length,
      contentHash: hash,
      ...(input.params ? { params: input.params } : {}),
      ...(input.actor ? { requestedBy: input.actor } : {}),
    });
    await appendAuditIn(db, {
      actor: input.actor ?? { label: generatedBy },
      action: "reporting.report.generated",
      resourceType: "report",
      resourceId: def.key,
      outcome: "success",
      metadata: { format, rowCount: rows.length, contentHash: hash, runId: r.id },
    });
    return r;
  });

  return { content, mediaType, filename, run, provenance };
}
