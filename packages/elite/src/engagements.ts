/**
 * Engagements — the unit of expert-led work. An engagement groups authorised
 * testing (Engine scopes) and the evidence it yields (Proof) into a
 * client-facing deliverable with a lifecycle. It references scopes and evidence;
 * it never forks their management.
 */
import { type Principal, type TenantContext } from "@offensor/platform-core";
import { withTenant } from "@offensor/data";
import { appendAuditIn } from "@offensor/audit";
import { ValidationError, NotFoundError } from "@offensor/platform-core";
import { EngagementId } from "./ids.js";

export type EngagementType = "penetration_test" | "red_team" | "advisory" | "incident_response" | "tabletop";
export type EngagementStatus = "proposed" | "scoping" | "active" | "delivered" | "closed";

const TYPES: EngagementType[] = ["penetration_test", "red_team", "advisory", "incident_response", "tabletop"];

/** Allowed forward transitions. An engagement never moves backwards. */
const TRANSITIONS: Record<EngagementStatus, EngagementStatus[]> = {
  proposed: ["scoping", "active", "closed"],
  scoping: ["active", "closed"],
  active: ["delivered", "closed"],
  delivered: ["closed"],
  closed: [],
};

export interface Engagement {
  id: string;
  name: string;
  clientReference?: string;
  type: EngagementType;
  status: EngagementStatus;
  leadUserId?: string;
  summary?: string;
  scopeIds: string[];
  startedAt?: string;
  deliveredAt?: string;
  createdBy?: string;
  createdAt: string;
  updatedAt: string;
}

interface Row {
  id: string; name: string; client_reference: string | null; engagement_type: EngagementType;
  status: EngagementStatus; lead_user_id: string | null; summary: string | null;
  scope_ids: unknown; started_at: string | null; delivered_at: string | null;
  created_by: string | null; created_at: string; updated_at: string;
}
const COLS = `id, name, client_reference, engagement_type, status, lead_user_id, summary,
  scope_ids, started_at, delivered_at, created_by, created_at, updated_at`;

function toEngagement(r: Row): Engagement {
  return {
    id: r.id, name: r.name,
    ...(r.client_reference ? { clientReference: r.client_reference } : {}),
    type: r.engagement_type, status: r.status,
    ...(r.lead_user_id ? { leadUserId: r.lead_user_id } : {}),
    ...(r.summary ? { summary: r.summary } : {}),
    scopeIds: Array.isArray(r.scope_ids) ? (r.scope_ids as string[]) : [],
    ...(r.started_at ? { startedAt: r.started_at } : {}),
    ...(r.delivered_at ? { deliveredAt: r.delivered_at } : {}),
    ...(r.created_by ? { createdBy: r.created_by } : {}),
    createdAt: r.created_at, updatedAt: r.updated_at,
  };
}

type Ctx = TenantContext & { principal?: Principal };

export interface CreateEngagementInput {
  name: string;
  type?: EngagementType;
  clientReference?: string;
  summary?: string;
  leadUserId?: string;
  scopeIds?: string[];
}

export async function createEngagement(ctx: Ctx, input: CreateEngagementInput): Promise<Engagement> {
  if (!input.name || input.name.trim() === "") {
    throw new ValidationError("engagement name is required", { safeMessage: "an engagement name is required" });
  }
  const type = input.type ?? "advisory";
  if (!TYPES.includes(type)) {
    throw new ValidationError(`unknown engagement type: ${type}`, { safeMessage: "unknown engagement type" });
  }
  return withTenant(ctx, async (db) => {
    const id = EngagementId.generate();
    const row = await db.one<Row>(
      `INSERT INTO engagements (id, org_id, name, client_reference, engagement_type, summary, lead_user_id, scope_ids, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9)
       RETURNING ${COLS}`,
      [
        id, ctx.orgId, input.name.trim(), input.clientReference ?? null, type,
        input.summary ?? null, input.leadUserId ?? null,
        JSON.stringify(input.scopeIds ?? []), ctx.principal ? String(ctx.principal.id) : null,
      ],
    );
    await appendAuditIn(db, {
      actor: ctx.principal ?? { label: "elite" },
      action: "elite.engagement.create",
      resourceType: "engagement",
      resourceId: id,
      outcome: "success",
      metadata: { type, scopeCount: (input.scopeIds ?? []).length },
    });
    return toEngagement(row);
  });
}

export async function listEngagements(ctx: TenantContext): Promise<Engagement[]> {
  return withTenant(ctx, async (db) => {
    const rows = await db.query<Row>(
      `SELECT ${COLS} FROM engagements WHERE org_id = $1 ORDER BY created_at DESC`,
      [ctx.orgId],
    );
    return rows.map(toEngagement);
  });
}

export async function getEngagement(ctx: TenantContext, id: string): Promise<Engagement | null> {
  return withTenant(ctx, async (db) => {
    const row = await db.maybeOne<Row>(`SELECT ${COLS} FROM engagements WHERE id = $1`, [id]);
    return row ? toEngagement(row) : null;
  });
}

export interface UpdateEngagementInput {
  name?: string;
  clientReference?: string;
  summary?: string;
  leadUserId?: string | null;
  scopeIds?: string[];
}

/** Patch mutable fields (not status — see advanceEngagement). */
export async function updateEngagement(ctx: Ctx, id: string, patch: UpdateEngagementInput): Promise<Engagement> {
  return withTenant(ctx, async (db) => {
    const existing = await db.maybeOne<Row>(`SELECT ${COLS} FROM engagements WHERE id = $1 FOR UPDATE`, [id]);
    if (!existing) throw new NotFoundError("engagement not found");
    const row = await db.one<Row>(
      `UPDATE engagements SET
         name = $2,
         client_reference = $3,
         summary = $4,
         lead_user_id = $5,
         scope_ids = $6::jsonb,
         updated_at = now()
       WHERE id = $1 RETURNING ${COLS}`,
      [
        id,
        patch.name?.trim() || existing.name,
        patch.clientReference !== undefined ? patch.clientReference : existing.client_reference,
        patch.summary !== undefined ? patch.summary : existing.summary,
        patch.leadUserId !== undefined ? patch.leadUserId : existing.lead_user_id,
        JSON.stringify(patch.scopeIds ?? (Array.isArray(existing.scope_ids) ? existing.scope_ids : [])),
      ],
    );
    await appendAuditIn(db, {
      actor: ctx.principal ?? { label: "elite" },
      action: "elite.engagement.update",
      resourceType: "engagement",
      resourceId: id,
      outcome: "success",
      metadata: {},
    });
    return toEngagement(row);
  });
}

/** Advance the engagement lifecycle (forward-only), stamping timestamps. */
export async function advanceEngagement(ctx: Ctx, id: string, to: EngagementStatus): Promise<Engagement> {
  return withTenant(ctx, async (db) => {
    const existing = await db.maybeOne<Row>(`SELECT ${COLS} FROM engagements WHERE id = $1 FOR UPDATE`, [id]);
    if (!existing) throw new NotFoundError("engagement not found");
    if (existing.status === to) return toEngagement(existing);
    if (!TRANSITIONS[existing.status].includes(to)) {
      throw new ValidationError(`cannot move engagement from ${existing.status} to ${to}`, {
        safeMessage: `this engagement cannot move from ${existing.status} to ${to}`,
      });
    }
    const setStarted = to === "active" && !existing.started_at;
    const setDelivered = to === "delivered" && !existing.delivered_at;
    const row = await db.one<Row>(
      `UPDATE engagements SET
         status = $2,
         started_at = CASE WHEN $3 THEN now() ELSE started_at END,
         delivered_at = CASE WHEN $4 THEN now() ELSE delivered_at END,
         updated_at = now()
       WHERE id = $1 RETURNING ${COLS}`,
      [id, to, setStarted, setDelivered],
    );
    await appendAuditIn(db, {
      actor: ctx.principal ?? { label: "elite" },
      action: "elite.engagement.advance",
      resourceType: "engagement",
      resourceId: id,
      outcome: "success",
      metadata: { from: existing.status, to },
    });
    return toEngagement(row);
  });
}
