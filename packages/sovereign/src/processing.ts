/**
 * Data-processing records — the inventory of data categories a tenant
 * processes, each with a declared residency region, legal basis and retention.
 * These feed the sovereignty posture and the rendered deployment config.
 */
import { type Principal, type TenantContext } from "@offensor/platform-core";
import { withTenant } from "@offensor/data";
import { appendAuditIn } from "@offensor/audit";
import { ValidationError, NotFoundError } from "@offensor/platform-core";
import { ProcessingRecordId } from "./ids.js";

export interface ProcessingRecord {
  id: string;
  dataCategory: string;
  purpose?: string;
  residencyRegion?: string;
  legalBasis?: string;
  retentionDays?: number;
  containsPii: boolean;
  createdBy?: string;
  createdAt: string;
  updatedAt: string;
}

interface Row {
  id: string; data_category: string; purpose: string | null; residency_region: string | null;
  legal_basis: string | null; retention_days: number | null; contains_pii: boolean;
  created_by: string | null; created_at: string; updated_at: string;
}
const COLS = `id, data_category, purpose, residency_region, legal_basis, retention_days,
  contains_pii, created_by, created_at, updated_at`;

function toRecord(r: Row): ProcessingRecord {
  return {
    id: r.id, dataCategory: r.data_category,
    ...(r.purpose ? { purpose: r.purpose } : {}),
    ...(r.residency_region ? { residencyRegion: r.residency_region } : {}),
    ...(r.legal_basis ? { legalBasis: r.legal_basis } : {}),
    ...(r.retention_days !== null ? { retentionDays: r.retention_days } : {}),
    containsPii: r.contains_pii,
    ...(r.created_by ? { createdBy: r.created_by } : {}),
    createdAt: r.created_at, updatedAt: r.updated_at,
  };
}

type Ctx = TenantContext & { principal?: Principal };

export interface ProcessingRecordInput {
  dataCategory: string;
  purpose?: string;
  residencyRegion?: string;
  legalBasis?: string;
  retentionDays?: number;
  containsPii?: boolean;
}

export async function addProcessingRecord(ctx: Ctx, input: ProcessingRecordInput): Promise<ProcessingRecord> {
  if (!input.dataCategory || input.dataCategory.trim() === "") {
    throw new ValidationError("data category is required", { safeMessage: "a data category is required" });
  }
  if (input.retentionDays !== undefined && (!Number.isFinite(input.retentionDays) || input.retentionDays < 0)) {
    throw new ValidationError("retentionDays must be a non-negative number", { safeMessage: "retention must be a non-negative number of days" });
  }
  return withTenant(ctx, async (db) => {
    const id = ProcessingRecordId.generate();
    const row = await db.one<Row>(
      `INSERT INTO data_processing_records
         (id, org_id, data_category, purpose, residency_region, legal_basis, retention_days, contains_pii, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
       RETURNING ${COLS}`,
      [id, ctx.orgId, input.dataCategory.trim(), input.purpose ?? null, input.residencyRegion ?? null,
        input.legalBasis ?? null, input.retentionDays ?? null, input.containsPii ?? false,
        ctx.principal ? String(ctx.principal.id) : null],
    );
    await appendAuditIn(db, {
      actor: ctx.principal ?? { label: "sovereign" },
      action: "sovereign.processing.add",
      resourceType: "data_processing_record",
      resourceId: id,
      outcome: "success",
      metadata: { dataCategory: input.dataCategory.trim(), containsPii: input.containsPii ?? false },
    });
    return toRecord(row);
  });
}

export async function updateProcessingRecord(ctx: Ctx, id: string, patch: Partial<ProcessingRecordInput>): Promise<ProcessingRecord> {
  if (patch.retentionDays !== undefined && (!Number.isFinite(patch.retentionDays) || patch.retentionDays < 0)) {
    throw new ValidationError("retentionDays must be a non-negative number", { safeMessage: "retention must be a non-negative number of days" });
  }
  return withTenant(ctx, async (db) => {
    const existing = await db.maybeOne<Row>(`SELECT ${COLS} FROM data_processing_records WHERE id = $1 FOR UPDATE`, [id]);
    if (!existing) throw new NotFoundError("processing record not found");
    const row = await db.one<Row>(
      `UPDATE data_processing_records SET
         data_category = $2, purpose = $3, residency_region = $4, legal_basis = $5,
         retention_days = $6, contains_pii = $7, updated_at = now()
       WHERE id = $1 RETURNING ${COLS}`,
      [id,
        patch.dataCategory?.trim() || existing.data_category,
        patch.purpose !== undefined ? patch.purpose : existing.purpose,
        patch.residencyRegion !== undefined ? patch.residencyRegion : existing.residency_region,
        patch.legalBasis !== undefined ? patch.legalBasis : existing.legal_basis,
        patch.retentionDays !== undefined ? patch.retentionDays : existing.retention_days,
        patch.containsPii !== undefined ? patch.containsPii : existing.contains_pii],
    );
    await appendAuditIn(db, {
      actor: ctx.principal ?? { label: "sovereign" },
      action: "sovereign.processing.update",
      resourceType: "data_processing_record",
      resourceId: id,
      outcome: "success",
      metadata: {},
    });
    return toRecord(row);
  });
}

export async function listProcessingRecords(ctx: TenantContext): Promise<ProcessingRecord[]> {
  return withTenant(ctx, async (db) => {
    const rows = await db.query<Row>(
      `SELECT ${COLS} FROM data_processing_records WHERE org_id = $1 ORDER BY created_at DESC`, [ctx.orgId]);
    return rows.map(toRecord);
  });
}
