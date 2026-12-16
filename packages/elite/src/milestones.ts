/**
 * Engagement milestones — the plan of record for an engagement. Ordered,
 * status-tracked steps (pending → in_progress → done).
 */
import { type Principal, type TenantContext } from "@offensor/platform-core";
import { withTenant } from "@offensor/data";
import { appendAuditIn } from "@offensor/audit";
import { ValidationError, NotFoundError } from "@offensor/platform-core";
import { MilestoneId } from "./ids.js";

export type MilestoneStatus = "pending" | "in_progress" | "done";
const STATUSES: MilestoneStatus[] = ["pending", "in_progress", "done"];

export interface Milestone {
  id: string;
  engagementId: string;
  title: string;
  status: MilestoneStatus;
  position: number;
  dueAt?: string;
  createdAt: string;
  updatedAt: string;
}

interface Row {
  id: string; engagement_id: string; title: string; status: MilestoneStatus;
  position: number; due_at: string | null; created_at: string; updated_at: string;
}
const COLS = `id, engagement_id, title, status, position, due_at, created_at, updated_at`;
function toMilestone(r: Row): Milestone {
  return {
    id: r.id, engagementId: r.engagement_id, title: r.title, status: r.status,
    position: r.position, ...(r.due_at ? { dueAt: r.due_at } : {}),
    createdAt: r.created_at, updatedAt: r.updated_at,
  };
}

type Ctx = TenantContext & { principal?: Principal };

export interface AddMilestoneInput {
  engagementId: string;
  title: string;
  dueAt?: string;
}

export async function addMilestone(ctx: Ctx, input: AddMilestoneInput): Promise<Milestone> {
  if (!input.engagementId || !input.title?.trim()) {
    throw new ValidationError("engagementId and title are required", {
      safeMessage: "an engagement and a title are required",
    });
  }
  return withTenant(ctx, async (db) => {
    // The engagement must exist in this tenant (RLS already scopes it).
    const eng = await db.maybeOne<{ id: string }>(`SELECT id FROM engagements WHERE id = $1`, [input.engagementId]);
    if (!eng) throw new NotFoundError("engagement not found");
    const next = await db.one<{ n: number }>(
      `SELECT COALESCE(MAX(position) + 1, 0) AS n FROM engagement_milestones WHERE engagement_id = $1`,
      [input.engagementId],
    );
    const id = MilestoneId.generate();
    const row = await db.one<Row>(
      `INSERT INTO engagement_milestones (id, org_id, engagement_id, title, position, due_at)
       VALUES ($1,$2,$3,$4,$5,$6) RETURNING ${COLS}`,
      [id, ctx.orgId, input.engagementId, input.title.trim(), next.n, input.dueAt ?? null],
    );
    await appendAuditIn(db, {
      actor: ctx.principal ?? { label: "elite" },
      action: "elite.milestone.add",
      resourceType: "engagement_milestone",
      resourceId: id,
      outcome: "success",
      metadata: { engagementId: input.engagementId },
    });
    return toMilestone(row);
  });
}

export async function setMilestoneStatus(ctx: Ctx, id: string, status: MilestoneStatus): Promise<Milestone> {
  if (!STATUSES.includes(status)) {
    throw new ValidationError(`unknown milestone status: ${status}`, { safeMessage: "unknown milestone status" });
  }
  return withTenant(ctx, async (db) => {
    const row = await db.maybeOne<Row>(
      `UPDATE engagement_milestones SET status = $2, updated_at = now() WHERE id = $1 RETURNING ${COLS}`,
      [id, status],
    );
    if (!row) throw new NotFoundError("milestone not found");
    await appendAuditIn(db, {
      actor: ctx.principal ?? { label: "elite" },
      action: "elite.milestone.status",
      resourceType: "engagement_milestone",
      resourceId: id,
      outcome: "success",
      metadata: { status },
    });
    return toMilestone(row);
  });
}

export async function listMilestones(ctx: TenantContext, engagementId: string): Promise<Milestone[]> {
  return withTenant(ctx, async (db) => {
    const rows = await db.query<Row>(
      `SELECT ${COLS} FROM engagement_milestones WHERE engagement_id = $1 ORDER BY position ASC`,
      [engagementId],
    );
    return rows.map(toMilestone);
  });
}
