/**
 * The report-run ledger: a durable, append-only, tenant-scoped record of every
 * report produced. Writing a run is INSERT-only (the table blocks UPDATE/DELETE
 * via deny_mutation), so provenance cannot be rewritten after the fact.
 */

import { type TenantContext, type Principal } from "@offensor/platform-core";
import { withTenant, type TenantSession } from "@offensor/data";
import { ReportRunId } from "./ids.js";
import type { Classification } from "./provenance.js";

export interface ReportRun {
  id: string;
  reportKey: string;
  format: "csv" | "html";
  classification: Classification;
  rowCount: number;
  contentHash: string;
  params: Record<string, unknown>;
  requestedBy: string | null;
  createdAt: string;
}

interface Row {
  id: string;
  report_key: string;
  format: "csv" | "html";
  classification: Classification;
  row_count: number;
  content_hash: string;
  params: Record<string, unknown>;
  requested_by: string | null;
  created_at: Date;
}

const COLS = "id, report_key, format, classification, row_count, content_hash, params, requested_by, created_at";

function toRun(r: Row): ReportRun {
  return {
    id: r.id,
    reportKey: r.report_key,
    format: r.format,
    classification: r.classification,
    rowCount: r.row_count,
    contentHash: r.content_hash,
    params: r.params,
    requestedBy: r.requested_by,
    createdAt: r.created_at.toISOString(),
  };
}

export interface RecordRunInput {
  reportKey: string;
  format: "csv" | "html";
  classification: Classification;
  rowCount: number;
  contentHash: string;
  params?: Record<string, unknown>;
  requestedBy?: Principal | { id?: string; label: string };
}

export async function recordReportRunIn(db: TenantSession, input: RecordRunInput): Promise<ReportRun> {
  const id = ReportRunId.generate();
  const requestedBy =
    input.requestedBy && "id" in input.requestedBy
      ? (input.requestedBy.id ?? input.requestedBy.label)
      : input.requestedBy?.label ?? null;
  const row = await db.one<Row>(
    `INSERT INTO report_runs (id, org_id, report_key, format, classification, row_count, content_hash, params, requested_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9)
     RETURNING ${COLS}`,
    [
      id, db.orgId, input.reportKey, input.format, input.classification,
      input.rowCount, input.contentHash, JSON.stringify(input.params ?? {}), requestedBy,
    ],
  );
  return toRun(row);
}

export async function listReportRuns(ctx: TenantContext, limit = 100): Promise<ReportRun[]> {
  const n = Math.min(Math.max(limit, 1), 500);
  return withTenant(ctx, async (db) => {
    const rows = await db.query<Row>(
      `SELECT ${COLS} FROM report_runs ORDER BY created_at DESC LIMIT ${n}`,
    );
    return rows.map(toRun);
  });
}

export async function getReportRun(ctx: TenantContext, id: string): Promise<ReportRun | null> {
  return withTenant(ctx, async (db) => {
    const row = await db.maybeOne<Row>(`SELECT ${COLS} FROM report_runs WHERE id = $1`, [id]);
    return row ? toRun(row) : null;
  });
}
