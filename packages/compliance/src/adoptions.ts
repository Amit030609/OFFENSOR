/**
 * Framework adoptions — which compliance frameworks an organisation actively
 * tracks. The framework catalogue itself is global reference data (Proof); this
 * records the tenant's decision to govern against one.
 */
import { type Principal, type TenantContext } from "@offensor/platform-core";
import { withTenant } from "@offensor/data";
import { appendAuditIn } from "@offensor/audit";
import { ValidationError, NotFoundError } from "@offensor/platform-core";
import { FrameworkAdoptionId } from "./ids.js";

export interface FrameworkAdoption {
  id: string;
  frameworkId: string;
  status: "active" | "archived";
  adoptedBy?: string;
  createdAt: string;
  updatedAt: string;
}

interface Row {
  id: string; framework_id: string; status: "active" | "archived";
  adopted_by: string | null; created_at: string; updated_at: string;
}
const COLS = `id, framework_id, status, adopted_by, created_at, updated_at`;
function toAdoption(r: Row): FrameworkAdoption {
  return {
    id: r.id, frameworkId: r.framework_id, status: r.status,
    ...(r.adopted_by ? { adoptedBy: r.adopted_by } : {}),
    createdAt: r.created_at, updatedAt: r.updated_at,
  };
}

type Ctx = TenantContext & { principal?: Principal };

/** Adopt a framework (idempotent: re-activates an archived adoption). */
export async function adoptFramework(ctx: Ctx, frameworkId: string): Promise<FrameworkAdoption> {
  if (!frameworkId || frameworkId.trim() === "") {
    throw new ValidationError("frameworkId is required", { safeMessage: "a framework must be named" });
  }
  return withTenant(ctx, async (db) => {
    // The framework must exist in the global catalogue.
    const fw = await db.maybeOne<{ id: string }>(`SELECT id FROM frameworks WHERE id = $1`, [frameworkId]);
    if (!fw) throw new NotFoundError("framework not found");

    const id = FrameworkAdoptionId.generate();
    const row = await db.one<Row>(
      `INSERT INTO framework_adoptions (id, org_id, framework_id, status, adopted_by)
       VALUES ($1,$2,$3,'active',$4)
       ON CONFLICT (org_id, framework_id)
         DO UPDATE SET status = 'active', updated_at = now()
       RETURNING ${COLS}`,
      [id, ctx.orgId, frameworkId, ctx.principal ? String(ctx.principal.id) : null],
    );
    await appendAuditIn(db, {
      actor: ctx.principal ?? { label: "compliance" },
      action: "compliance.framework.adopt",
      resourceType: "framework_adoption",
      resourceId: row.id,
      outcome: "success",
      metadata: { frameworkId },
    });
    return toAdoption(row);
  });
}

/** Archive an adoption (stops active tracking; history is preserved). */
export async function archiveAdoption(ctx: Ctx, frameworkId: string): Promise<FrameworkAdoption> {
  return withTenant(ctx, async (db) => {
    const row = await db.maybeOne<Row>(
      `UPDATE framework_adoptions SET status = 'archived', updated_at = now()
       WHERE org_id = $1 AND framework_id = $2 RETURNING ${COLS}`,
      [ctx.orgId, frameworkId],
    );
    if (!row) throw new NotFoundError("adoption not found");
    await appendAuditIn(db, {
      actor: ctx.principal ?? { label: "compliance" },
      action: "compliance.framework.archive",
      resourceType: "framework_adoption",
      resourceId: row.id,
      outcome: "success",
      metadata: { frameworkId },
    });
    return toAdoption(row);
  });
}

export async function listAdoptions(ctx: TenantContext): Promise<FrameworkAdoption[]> {
  return withTenant(ctx, async (db) => {
    const rows = await db.query<Row>(
      `SELECT ${COLS} FROM framework_adoptions WHERE org_id = $1 ORDER BY created_at ASC`,
      [ctx.orgId],
    );
    return rows.map(toAdoption);
  });
}
