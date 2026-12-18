/**
 * Remediation tracking.
 *
 * A remediation item is a tracked piece of work against a consolidated finding
 * (Proof evidence or DarkWatch intel — the sources carrying real record-level
 * severity). Every status change is written to an APPEND-ONLY history
 * (`remediation_events`, deny_mutation), so the remediation trail is an
 * accountability record, and every mutation is audited.
 */
import {
  type Principal, type TenantContext, ValidationError, NotFoundError,
} from "@offensor/platform-core";
import { withTenant } from "@offensor/data";
import { appendAuditIn } from "@offensor/audit";
import { RemediationId, RemediationEventId } from "./ids.js";
import {
  SEVERITIES, REMEDIATION_STATUSES,
  type RemediationItem, type RemediationEvent, type RemediationBoard,
  type RemediationStatus, type Severity,
} from "./types.js";

type Ctx = TenantContext & { principal?: Principal };
const actorId = (ctx: Ctx) => (ctx.principal ? String(ctx.principal.id) : null);
const actorLabel = (ctx: Ctx) => (ctx.principal?.label ? String(ctx.principal.label) : null);

interface ItemRow {
  id: string; source_product: string; source_ref: string; title: string; severity: Severity;
  status: RemediationStatus; owner_user_id: string | null; due_at: string | null;
  created_by: string | null; created_at: string; updated_at: string;
}
const ITEM_COLS =
  `id, source_product, source_ref, title, severity, status, owner_user_id, due_at, created_by, created_at, updated_at`;

function toItem(r: ItemRow): RemediationItem {
  return {
    id: r.id, sourceProduct: r.source_product as RemediationItem["sourceProduct"], sourceRef: r.source_ref,
    title: r.title, severity: r.severity, status: r.status,
    ...(r.owner_user_id ? { ownerUserId: r.owner_user_id } : {}),
    ...(r.due_at ? { dueAt: r.due_at } : {}),
    ...(r.created_by ? { createdBy: r.created_by } : {}),
    createdAt: r.created_at, updatedAt: r.updated_at,
  };
}

interface EventRow {
  id: string; item_id: string; kind: string; from_status: string | null; to_status: string | null;
  note: string | null; actor_id: string | null; actor_label: string | null; at: string;
}
function toEvent(r: EventRow): RemediationEvent {
  return {
    id: r.id, itemId: r.item_id, kind: r.kind,
    ...(r.from_status ? { fromStatus: r.from_status } : {}),
    ...(r.to_status ? { toStatus: r.to_status } : {}),
    ...(r.note ? { note: r.note } : {}),
    ...(r.actor_id ? { actorId: r.actor_id } : {}),
    ...(r.actor_label ? { actorLabel: r.actor_label } : {}),
    at: r.at,
  };
}

export interface CreateRemediationInput {
  sourceProduct: "proof" | "darkwatch" | "exposure";
  sourceRef: string;
  title: string;
  severity?: Severity;
  ownerUserId?: string;
  dueAt?: string;
}

/** Open a remediation item against a consolidated finding. Idempotent per source. */
export async function createRemediation(ctx: Ctx, input: CreateRemediationInput): Promise<RemediationItem> {
  if (!["proof", "darkwatch", "exposure"].includes(input.sourceProduct)) {
    throw new ValidationError("sourceProduct must be proof, darkwatch or exposure", { safeMessage: "invalid source product" });
  }
  if (!input.sourceRef?.trim()) throw new ValidationError("sourceRef is required", { safeMessage: "sourceRef is required" });
  if (!input.title?.trim()) throw new ValidationError("title is required", { safeMessage: "title is required" });
  const severity: Severity = input.severity ?? "medium";
  if (!SEVERITIES.includes(severity)) throw new ValidationError("invalid severity", { safeMessage: "invalid severity" });

  return withTenant(ctx, async (db) => {
    const existing = await db.maybeOne<ItemRow>(
      `SELECT ${ITEM_COLS} FROM remediation_items WHERE source_product = $1 AND source_ref = $2`,
      [input.sourceProduct, input.sourceRef.trim()],
    );
    if (existing) return toItem(existing); // idempotent: one item per finding

    const id = RemediationId.generate();
    const row = await db.one<ItemRow>(
      `INSERT INTO remediation_items (id, org_id, source_product, source_ref, title, severity, owner_user_id, due_at, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
       RETURNING ${ITEM_COLS}`,
      [id, ctx.orgId, input.sourceProduct, input.sourceRef.trim(), input.title.trim(), severity,
        input.ownerUserId ?? null, input.dueAt ?? null, actorId(ctx)],
    );
    await db.query(
      `INSERT INTO remediation_events (id, org_id, item_id, kind, to_status, actor_id, actor_label)
       VALUES ($1,$2,$3,'created','open',$4,$5)`,
      [RemediationEventId.generate(), ctx.orgId, id, actorId(ctx), actorLabel(ctx)],
    );
    await appendAuditIn(db, {
      actor: ctx.principal ?? { label: "command" },
      action: "command.remediation.create", resourceType: "remediation_item", resourceId: id,
      outcome: "success", metadata: { sourceProduct: input.sourceProduct, sourceRef: input.sourceRef.trim() },
    });
    return toItem(row);
  });
}

export interface UpdateRemediationInput { status: RemediationStatus; note?: string; ownerUserId?: string }

/** Change a remediation item's status (and/or owner), writing append-only history. */
export async function updateRemediationStatus(ctx: Ctx, id: string, input: UpdateRemediationInput): Promise<RemediationItem> {
  if (!REMEDIATION_STATUSES.includes(input.status)) {
    throw new ValidationError("invalid status", { safeMessage: "invalid status" });
  }
  return withTenant(ctx, async (db) => {
    const current = await db.maybeOne<ItemRow>(`SELECT ${ITEM_COLS} FROM remediation_items WHERE id = $1`, [id]);
    if (!current) throw new NotFoundError("remediation item not found");

    const row = await db.one<ItemRow>(
      `UPDATE remediation_items
          SET status = $2, owner_user_id = COALESCE($3, owner_user_id), updated_at = now()
        WHERE id = $1 RETURNING ${ITEM_COLS}`,
      [id, input.status, input.ownerUserId ?? null],
    );
    await db.query(
      `INSERT INTO remediation_events (id, org_id, item_id, kind, from_status, to_status, note, actor_id, actor_label)
       VALUES ($1,$2,$3,'status_change',$4,$5,$6,$7,$8)`,
      [RemediationEventId.generate(), ctx.orgId, id, current.status, input.status,
        input.note ?? null, actorId(ctx), actorLabel(ctx)],
    );
    await appendAuditIn(db, {
      actor: ctx.principal ?? { label: "command" },
      action: "command.remediation.status", resourceType: "remediation_item", resourceId: id,
      outcome: "success", metadata: { from: current.status, to: input.status },
    });
    return toItem(row);
  });
}

export interface RemediationFilter { status?: RemediationStatus; severity?: Severity; limit?: number }

export async function listRemediation(ctx: Ctx, filter: RemediationFilter = {}): Promise<RemediationBoard> {
  const limit = Math.min(Math.max(filter.limit ?? 200, 1), 500);
  return withTenant(ctx, async (db) => {
    const clauses: string[] = [];
    const params: unknown[] = [];
    if (filter.status) { params.push(filter.status); clauses.push(`status = $${params.length}`); }
    if (filter.severity) { params.push(filter.severity); clauses.push(`severity = $${params.length}`); }
    const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
    const rows = await db.query<ItemRow>(
      `SELECT ${ITEM_COLS} FROM remediation_items ${where}
        ORDER BY CASE severity WHEN 'critical' THEN 4 WHEN 'high' THEN 3 WHEN 'medium' THEN 2 WHEN 'low' THEN 1 ELSE 0 END DESC,
                 due_at NULLS LAST, created_at DESC
        LIMIT ${limit}`,
      params,
    );
    const byStatus: Record<string, number> = {};
    let overdue = 0;
    const now = Date.now();
    for (const r of rows) {
      byStatus[r.status] = (byStatus[r.status] ?? 0) + 1;
      if (r.due_at && new Date(r.due_at).getTime() < now && r.status !== "resolved" && r.status !== "accepted") overdue += 1;
    }
    return { items: rows.map(toItem), total: rows.length, byStatus, overdue, generatedAt: new Date().toISOString() };
  });
}

export async function remediationDetail(ctx: Ctx, id: string): Promise<{ item: RemediationItem; events: RemediationEvent[] }> {
  return withTenant(ctx, async (db) => {
    const item = await db.maybeOne<ItemRow>(`SELECT ${ITEM_COLS} FROM remediation_items WHERE id = $1`, [id]);
    if (!item) throw new NotFoundError("remediation item not found");
    const events = await db.query<EventRow>(
      `SELECT id, item_id, kind, from_status, to_status, note, actor_id, actor_label, at
         FROM remediation_events WHERE item_id = $1 ORDER BY at ASC`,
      [id],
    );
    return { item: toItem(item), events: events.map(toEvent) };
  });
}
