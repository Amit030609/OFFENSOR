/**
 * The evidence repository: persistence and retrieval of stored, signed records.
 *
 * Every row carries the full signed `offensor.evidence/v1` record as JSONB plus
 * extracted, indexed columns for search and filtering. Reads and writes go
 * through `withTenant`, so Row-Level Security guarantees a tenant can only ever
 * see or touch its own evidence — there is no code path that selects across
 * tenants.
 */

import type { TenantContext } from "@offensor/platform-core";
import { withTenant } from "@offensor/data";
import type { EvidenceRecord, FindingStatus, Severity } from "@offensor/evidence-schema";

export type EvidenceSource = "engine" | "arena" | "elite" | "manual";
export type Classification = "public" | "internal" | "confidential" | "restricted";

export interface StoredEvidence {
  id: string;
  orgId: string;
  findingId: string;
  version: number;
  isCurrent: boolean;
  supersedesId: string | null;
  source: EvidenceSource;
  assetId: string | null;
  severity: Severity;
  status: FindingStatus;
  proven: boolean;
  classification: Classification;
  findingText: string;
  merkleRoot: string | null;
  keyId: string;
  signature: string;
  issued: string | null;
  createdBy: string | null;
  createdAt: string;
  /** The full signed evidence record. */
  record: EvidenceRecord;
}

export interface EvidenceRow {
  id: string;
  org_id: string;
  finding_id: string;
  version: number;
  is_current: boolean;
  supersedes_id: string | null;
  source: EvidenceSource;
  asset_id: string | null;
  severity: Severity;
  status: FindingStatus;
  proven: boolean;
  classification: Classification;
  finding_text: string;
  merkle_root: string | null;
  key_id: string;
  signature: string;
  issued: string | null;
  created_by: string | null;
  created_at: Date;
  record: EvidenceRecord;
}

export const EVIDENCE_COLS =
  "id, org_id, finding_id, version, is_current, supersedes_id, source, asset_id, " +
  "severity, status, proven, classification, finding_text, merkle_root, key_id, " +
  "signature, issued, created_by, created_at, record";

export function toStored(r: EvidenceRow): StoredEvidence {
  return {
    id: r.id,
    orgId: r.org_id,
    findingId: r.finding_id,
    version: r.version,
    isCurrent: r.is_current,
    supersedesId: r.supersedes_id,
    source: r.source,
    assetId: r.asset_id,
    severity: r.severity,
    status: r.status,
    proven: r.proven,
    classification: r.classification,
    findingText: r.finding_text,
    merkleRoot: r.merkle_root,
    keyId: r.key_id,
    signature: r.signature,
    issued: r.issued,
    createdBy: r.created_by,
    createdAt: r.created_at.toISOString(),
    record: r.record,
  };
}

export interface EvidenceFilter {
  source?: EvidenceSource;
  severity?: Severity;
  status?: FindingStatus;
  assetId?: string;
  findingId?: string;
  classification?: Classification;
  /** Only current versions (default true). Set false to include superseded. */
  currentOnly?: boolean;
  /** Full-text search over the finding text. */
  search?: string;
  limit?: number;
  offset?: number;
}

export interface EvidencePage {
  items: StoredEvidence[];
  total: number;
  limit: number;
  offset: number;
}

/** One stored record by id, or null. */
export async function getEvidence(ctx: TenantContext, id: string): Promise<StoredEvidence | null> {
  return withTenant(ctx, async (db) => {
    const row = await db.maybeOne<EvidenceRow>(
      `SELECT ${EVIDENCE_COLS} FROM evidence_records WHERE org_id = $1 AND id = $2`,
      [ctx.orgId, id],
    );
    return row ? toStored(row) : null;
  });
}

/** Current (latest) version of a finding, or null. */
export async function getByFindingId(
  ctx: TenantContext,
  findingId: string,
): Promise<StoredEvidence | null> {
  return withTenant(ctx, async (db) => {
    const row = await db.maybeOne<EvidenceRow>(
      `SELECT ${EVIDENCE_COLS} FROM evidence_records
       WHERE org_id = $1 AND finding_id = $2 AND is_current = true`,
      [ctx.orgId, findingId],
    );
    return row ? toStored(row) : null;
  });
}

/** All versions of a finding, oldest first. */
export async function listVersions(
  ctx: TenantContext,
  findingId: string,
): Promise<StoredEvidence[]> {
  return withTenant(ctx, async (db) => {
    const rows = await db.query<EvidenceRow>(
      `SELECT ${EVIDENCE_COLS} FROM evidence_records
       WHERE org_id = $1 AND finding_id = $2 ORDER BY version ASC`,
      [ctx.orgId, findingId],
    );
    return rows.map(toStored);
  });
}

/** Search and filter stored evidence with a stable, paged result. */
export async function listEvidence(
  ctx: TenantContext,
  filter: EvidenceFilter = {},
): Promise<EvidencePage> {
  return withTenant(ctx, async (db) => {
    const clauses: string[] = ["org_id = $1"];
    const params: unknown[] = [ctx.orgId];
    const add = (sql: (ph: string) => string, val: unknown) => {
      params.push(val);
      clauses.push(sql(`$${params.length}`));
    };

    if (filter.currentOnly !== false) clauses.push("is_current = true");
    if (filter.source) add((p) => `source = ${p}`, filter.source);
    if (filter.severity) add((p) => `severity = ${p}`, filter.severity);
    if (filter.status) add((p) => `status = ${p}`, filter.status);
    if (filter.assetId) add((p) => `asset_id = ${p}`, filter.assetId);
    if (filter.findingId) add((p) => `finding_id = ${p}`, filter.findingId);
    if (filter.classification) add((p) => `classification = ${p}`, filter.classification);
    if (filter.search && filter.search.trim() !== "") {
      add(
        (p) => `to_tsvector('english', finding_text) @@ plainto_tsquery('english', ${p})`,
        filter.search.trim(),
      );
    }

    const where = `WHERE ${clauses.join(" AND ")}`;
    const limit = Math.min(Math.max(filter.limit ?? 50, 1), 500);
    const offset = Math.max(filter.offset ?? 0, 0);

    const countRow = await db.one<{ n: string }>(
      `SELECT count(*)::text AS n FROM evidence_records ${where}`,
      params,
    );
    // Order by severity (critical first) then recency, for a sensible default view.
    const rows = await db.query<EvidenceRow>(
      `SELECT ${EVIDENCE_COLS} FROM evidence_records ${where}
       ORDER BY
         CASE severity
           WHEN 'critical' THEN 0 WHEN 'high' THEN 1 WHEN 'medium' THEN 2
           WHEN 'low' THEN 3 ELSE 4 END,
         created_at DESC
       LIMIT ${limit} OFFSET ${offset}`,
      params,
    );
    return { items: rows.map(toStored), total: Number(countRow.n), limit, offset };
  });
}
