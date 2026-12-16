/**
 * Control ownership — assigns an accountable owner to a control within a
 * framework the organisation has adopted. Upserts per (framework, control).
 */
import { type Principal, type TenantContext } from "@offensor/platform-core";
import { withTenant } from "@offensor/data";
import { appendAuditIn } from "@offensor/audit";
import { ValidationError } from "@offensor/platform-core";
import { ControlAssignmentId } from "./ids.js";

export interface ControlAssignment {
  id: string;
  frameworkId: string;
  controlRef: string;
  ownerUserId?: string;
  note?: string;
  createdAt: string;
  updatedAt: string;
}

interface Row {
  id: string; framework_id: string; control_ref: string;
  owner_user_id: string | null; note: string | null;
  created_at: string; updated_at: string;
}
const COLS = `id, framework_id, control_ref, owner_user_id, note, created_at, updated_at`;
function toAssignment(r: Row): ControlAssignment {
  return {
    id: r.id, frameworkId: r.framework_id, controlRef: r.control_ref,
    ...(r.owner_user_id ? { ownerUserId: r.owner_user_id } : {}),
    ...(r.note ? { note: r.note } : {}),
    createdAt: r.created_at, updatedAt: r.updated_at,
  };
}

type Ctx = TenantContext & { principal?: Principal };

export interface AssignInput {
  frameworkId: string;
  controlRef: string;
  ownerUserId?: string;
  note?: string;
}

/** Assign (or re-assign) a control's owner. */
export async function assignControlOwner(ctx: Ctx, input: AssignInput): Promise<ControlAssignment> {
  if (!input.frameworkId || !input.controlRef) {
    throw new ValidationError("frameworkId and controlRef are required", {
      safeMessage: "a framework and control must be named",
    });
  }
  return withTenant(ctx, async (db) => {
    const id = ControlAssignmentId.generate();
    const row = await db.one<Row>(
      `INSERT INTO control_assignments (id, org_id, framework_id, control_ref, owner_user_id, note)
       VALUES ($1,$2,$3,$4,$5,$6)
       ON CONFLICT (org_id, framework_id, control_ref)
         DO UPDATE SET owner_user_id = EXCLUDED.owner_user_id, note = EXCLUDED.note, updated_at = now()
       RETURNING ${COLS}`,
      [id, ctx.orgId, input.frameworkId, input.controlRef, input.ownerUserId ?? null, input.note ?? null],
    );
    await appendAuditIn(db, {
      actor: ctx.principal ?? { label: "compliance" },
      action: "compliance.control.assign",
      resourceType: "control_assignment",
      resourceId: row.id,
      outcome: "success",
      metadata: { frameworkId: input.frameworkId, controlRef: input.controlRef, ownerUserId: input.ownerUserId ?? null },
    });
    return toAssignment(row);
  });
}

export async function listAssignments(ctx: TenantContext, frameworkId?: string): Promise<ControlAssignment[]> {
  return withTenant(ctx, async (db) => {
    const rows = frameworkId
      ? await db.query<Row>(
          `SELECT ${COLS} FROM control_assignments WHERE org_id = $1 AND framework_id = $2 ORDER BY control_ref ASC`,
          [ctx.orgId, frameworkId],
        )
      : await db.query<Row>(
          `SELECT ${COLS} FROM control_assignments WHERE org_id = $1 ORDER BY framework_id, control_ref ASC`,
          [ctx.orgId],
        );
    return rows.map(toAssignment);
  });
}
