/**
 * Engagement deliverables — client-facing artefacts (report, briefing,
 * attestation, rules-of-engagement) that may reference Proof evidence. They
 * iterate draft → in_review → delivered; delivery stamps a timestamp.
 */
import { type Principal, type TenantContext } from "@offensor/platform-core";
import { withTenant } from "@offensor/data";
import { appendAuditIn } from "@offensor/audit";
import { ValidationError, NotFoundError } from "@offensor/platform-core";
import { DeliverableId } from "./ids.js";

export type DeliverableKind = "report" | "briefing" | "attestation" | "roe";
export type DeliverableStatus = "draft" | "in_review" | "delivered";
const KINDS: DeliverableKind[] = ["report", "briefing", "attestation", "roe"];
const STATUSES: DeliverableStatus[] = ["draft", "in_review", "delivered"];

export interface Deliverable {
  id: string;
  engagementId: string;
  title: string;
  kind: DeliverableKind;
  status: DeliverableStatus;
  summary?: string;
  evidenceIds: string[];
  deliveredAt?: string;
  createdBy?: string;
  createdAt: string;
  updatedAt: string;
}

interface Row {
  id: string; engagement_id: string; title: string; kind: DeliverableKind; status: DeliverableStatus;
  summary: string | null; evidence_ids: unknown; delivered_at: string | null;
  created_by: string | null; created_at: string; updated_at: string;
}
const COLS = `id, engagement_id, title, kind, status, summary, evidence_ids, delivered_at,
  created_by, created_at, updated_at`;
function toDeliverable(r: Row): Deliverable {
  return {
    id: r.id, engagementId: r.engagement_id, title: r.title, kind: r.kind, status: r.status,
    ...(r.summary ? { summary: r.summary } : {}),
    evidenceIds: Array.isArray(r.evidence_ids) ? (r.evidence_ids as string[]) : [],
    ...(r.delivered_at ? { deliveredAt: r.delivered_at } : {}),
    ...(r.created_by ? { createdBy: r.created_by } : {}),
    createdAt: r.created_at, updatedAt: r.updated_at,
  };
}

type Ctx = TenantContext & { principal?: Principal };

export interface AddDeliverableInput {
  engagementId: string;
  title: string;
  kind?: DeliverableKind;
  summary?: string;
  evidenceIds?: string[];
}

export async function addDeliverable(ctx: Ctx, input: AddDeliverableInput): Promise<Deliverable> {
  if (!input.engagementId || !input.title?.trim()) {
    throw new ValidationError("engagementId and title are required", {
      safeMessage: "an engagement and a title are required",
    });
  }
  const kind = input.kind ?? "report";
  if (!KINDS.includes(kind)) {
    throw new ValidationError(`unknown deliverable kind: ${kind}`, { safeMessage: "unknown deliverable kind" });
  }
  return withTenant(ctx, async (db) => {
    const eng = await db.maybeOne<{ id: string }>(`SELECT id FROM engagements WHERE id = $1`, [input.engagementId]);
    if (!eng) throw new NotFoundError("engagement not found");
    const id = DeliverableId.generate();
    const row = await db.one<Row>(
      `INSERT INTO engagement_deliverables (id, org_id, engagement_id, title, kind, summary, evidence_ids, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8) RETURNING ${COLS}`,
      [
        id, ctx.orgId, input.engagementId, input.title.trim(), kind,
        input.summary ?? null, JSON.stringify(input.evidenceIds ?? []),
        ctx.principal ? String(ctx.principal.id) : null,
      ],
    );
    await appendAuditIn(db, {
      actor: ctx.principal ?? { label: "elite" },
      action: "elite.deliverable.add",
      resourceType: "engagement_deliverable",
      resourceId: id,
      outcome: "success",
      metadata: { engagementId: input.engagementId, kind, evidenceCount: (input.evidenceIds ?? []).length },
    });
    return toDeliverable(row);
  });
}

export async function setDeliverableStatus(ctx: Ctx, id: string, status: DeliverableStatus): Promise<Deliverable> {
  if (!STATUSES.includes(status)) {
    throw new ValidationError(`unknown deliverable status: ${status}`, { safeMessage: "unknown deliverable status" });
  }
  return withTenant(ctx, async (db) => {
    const setDelivered = status === "delivered";
    const row = await db.maybeOne<Row>(
      `UPDATE engagement_deliverables SET
         status = $2,
         delivered_at = CASE WHEN $3 AND delivered_at IS NULL THEN now() ELSE delivered_at END,
         updated_at = now()
       WHERE id = $1 RETURNING ${COLS}`,
      [id, status, setDelivered],
    );
    if (!row) throw new NotFoundError("deliverable not found");
    await appendAuditIn(db, {
      actor: ctx.principal ?? { label: "elite" },
      action: "elite.deliverable.status",
      resourceType: "engagement_deliverable",
      resourceId: id,
      outcome: "success",
      metadata: { status },
    });
    return toDeliverable(row);
  });
}

export async function listDeliverables(ctx: TenantContext, engagementId: string): Promise<Deliverable[]> {
  return withTenant(ctx, async (db) => {
    const rows = await db.query<Row>(
      `SELECT ${COLS} FROM engagement_deliverables WHERE engagement_id = $1 ORDER BY created_at DESC`,
      [engagementId],
    );
    return rows.map(toDeliverable);
  });
}
