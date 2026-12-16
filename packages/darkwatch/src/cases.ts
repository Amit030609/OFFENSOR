/**
 * Cases — investigation and guided response over intelligence records. A case
 * groups related intel, tracks status and owner, and records every response
 * action in an append-only event log (the accountability trail). Response
 * actions that would touch external systems are recorded here as intent; the
 * actual execution is gated by the customer's own authorisation elsewhere.
 */
import { type Principal, type TenantContext, ValidationError, NotFoundError } from "@offensor/platform-core";
import { withTenant } from "@offensor/data";
import { appendAuditIn } from "@offensor/audit";
import { CaseId, CaseEventId } from "./ids.js";
import {
  type DarkwatchCase, type CaseEvent, type CaseStatus, type Severity,
  SEVERITIES,
} from "./types.js";

type Ctx = TenantContext & { principal?: Principal };
const actorId = (ctx: Ctx) => (ctx.principal ? String(ctx.principal.id) : null);
const actorLabel = (ctx: Ctx) => (ctx.principal?.label ? String(ctx.principal.label) : null);

const CASE_STATUSES: CaseStatus[] = ["open", "investigating", "contained", "resolved", "false_positive"];
/** Known guided-response actions. The list is advisory; any kebab action is accepted. */
export const RESPONSE_ACTIONS = [
  "credential_reset_requested", "sessions_revoked", "mfa_enforced", "security_team_notified",
  "accounts_reviewed", "domain_blocked", "phishing_investigated", "brand_team_notified",
  "third_party_review_started", "incident_created", "evidence_attached", "closure_verified",
] as const;

interface CaseRow {
  id: string; title: string; status: CaseStatus; severity: Severity; owner_user_id: string | null;
  summary: string | null; intel_ids: unknown; created_by: string | null; created_at: string; updated_at: string;
}
const CASE_COLS = `id, title, status, severity, owner_user_id, summary, intel_ids, created_by, created_at, updated_at`;

function ids(v: unknown): string[] { return Array.isArray(v) ? (v as string[]) : []; }
function toCase(r: CaseRow): DarkwatchCase {
  return {
    id: r.id, title: r.title, status: r.status, severity: r.severity,
    ...(r.owner_user_id ? { ownerUserId: r.owner_user_id } : {}),
    ...(r.summary ? { summary: r.summary } : {}),
    intelIds: ids(r.intel_ids),
    ...(r.created_by ? { createdBy: r.created_by } : {}),
    createdAt: r.created_at, updatedAt: r.updated_at,
  };
}

interface EventRow {
  id: string; case_id: string; kind: string; action: string | null; detail: unknown;
  actor_id: string | null; actor_label: string | null; at: string;
}
function toEvent(r: EventRow): CaseEvent {
  return {
    id: r.id, caseId: r.case_id, kind: r.kind,
    ...(r.action ? { action: r.action } : {}),
    detail: (r.detail && typeof r.detail === "object" ? r.detail : {}) as Record<string, unknown>,
    ...(r.actor_id ? { actorId: r.actor_id } : {}),
    ...(r.actor_label ? { actorLabel: r.actor_label } : {}),
    at: r.at,
  };
}

export interface OpenCaseInput {
  title: string;
  severity?: Severity;
  summary?: string;
  intelIds?: string[];
  ownerUserId?: string;
}

export async function openCase(ctx: Ctx, input: OpenCaseInput): Promise<DarkwatchCase> {
  if (!input.title || input.title.trim() === "") {
    throw new ValidationError("case title is required", { safeMessage: "a case title is required" });
  }
  const severity = input.severity ?? "medium";
  if (!SEVERITIES.includes(severity)) throw new ValidationError("invalid severity", { safeMessage: "invalid severity" });

  return withTenant(ctx, async (db) => {
    // Only intel that exists in THIS tenant may be attached (RLS already scopes it).
    const intelIds = input.intelIds ?? [];
    if (intelIds.length > 0) {
      const found = await db.query<{ id: string }>(
        `SELECT id FROM darkwatch_intel WHERE id = ANY($1)`, [intelIds],
      );
      const ok = new Set(found.map((r) => r.id));
      for (const id of intelIds) if (!ok.has(id)) throw new ValidationError("unknown intelligence record", { safeMessage: "unknown intelligence record" });
    }
    const id = CaseId.generate();
    const row = await db.one<CaseRow>(
      `INSERT INTO darkwatch_cases (id, org_id, title, severity, summary, intel_ids, owner_user_id, created_by)
       VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7,$8)
       RETURNING ${CASE_COLS}`,
      [id, ctx.orgId, input.title.trim(), severity, input.summary ?? null,
        JSON.stringify(intelIds), input.ownerUserId ?? null, actorId(ctx)],
    );
    await db.one<{ id: string }>(
      `INSERT INTO darkwatch_case_events (id, org_id, case_id, kind, actor_id, actor_label, detail)
       VALUES ($1,$2,$3,'opened',$4,$5,$6::jsonb) RETURNING id`,
      [CaseEventId.generate(), ctx.orgId, id, actorId(ctx), actorLabel(ctx), JSON.stringify({ severity })],
    );
    await appendAuditIn(db, {
      actor: ctx.principal ?? { label: "darkwatch" },
      action: "darkwatch.case.open", resourceType: "darkwatch_case", resourceId: id,
      outcome: "success", metadata: { severity, intel: intelIds.length },
    });
    return toCase(row);
  });
}

export async function listCases(ctx: TenantContext): Promise<DarkwatchCase[]> {
  return withTenant(ctx, async (db) => {
    const rows = await db.query<CaseRow>(`SELECT ${CASE_COLS} FROM darkwatch_cases ORDER BY created_at DESC`);
    return rows.map(toCase);
  });
}

export interface CaseDetail {
  case: DarkwatchCase;
  events: CaseEvent[];
}

export async function caseDetail(ctx: TenantContext, id: string): Promise<CaseDetail> {
  return withTenant(ctx, async (db) => {
    const row = await db.maybeOne<CaseRow>(`SELECT ${CASE_COLS} FROM darkwatch_cases WHERE id = $1`, [id]);
    if (!row) throw new NotFoundError("case not found");
    const events = await db.query<EventRow>(
      `SELECT id, case_id, kind, action, detail, actor_id, actor_label, at
       FROM darkwatch_case_events WHERE case_id = $1 ORDER BY at ASC`, [id],
    );
    return { case: toCase(row), events: events.map(toEvent) };
  });
}

export async function setCaseStatus(ctx: Ctx, id: string, status: CaseStatus): Promise<DarkwatchCase> {
  if (!CASE_STATUSES.includes(status)) throw new ValidationError("invalid status", { safeMessage: "invalid status" });
  return withTenant(ctx, async (db) => {
    const row = await db.maybeOne<CaseRow>(
      `UPDATE darkwatch_cases SET status = $2, updated_at = now() WHERE id = $1 RETURNING ${CASE_COLS}`, [id, status],
    );
    if (!row) throw new NotFoundError("case not found");
    await db.one<{ id: string }>(
      `INSERT INTO darkwatch_case_events (id, org_id, case_id, kind, action, actor_id, actor_label, detail)
       VALUES ($1,$2,$3,'status_change',$4,$5,$6,$7::jsonb) RETURNING id`,
      [CaseEventId.generate(), ctx.orgId, id, status, actorId(ctx), actorLabel(ctx), JSON.stringify({ status })],
    );
    await appendAuditIn(db, {
      actor: ctx.principal ?? { label: "darkwatch" },
      action: "darkwatch.case.status", resourceType: "darkwatch_case", resourceId: id,
      outcome: "success", metadata: { status },
    });
    return toCase(row);
  });
}

export interface ResponseActionInput {
  action: string;
  note?: string;
  detail?: Record<string, unknown>;
}

/** Record a guided-response action against a case (append-only). */
export async function recordResponseAction(ctx: Ctx, caseId: string, input: ResponseActionInput): Promise<CaseEvent> {
  if (!input.action || input.action.trim() === "") {
    throw new ValidationError("a response action is required", { safeMessage: "a response action is required" });
  }
  return withTenant(ctx, async (db) => {
    const exists = await db.maybeOne<{ id: string }>(`SELECT id FROM darkwatch_cases WHERE id = $1`, [caseId]);
    if (!exists) throw new NotFoundError("case not found");
    const eid = CaseEventId.generate();
    const row = await db.one<EventRow>(
      `INSERT INTO darkwatch_case_events (id, org_id, case_id, kind, action, detail, actor_id, actor_label)
       VALUES ($1,$2,$3,'response_action',$4,$5::jsonb,$6,$7)
       RETURNING id, case_id, kind, action, detail, actor_id, actor_label, at`,
      [eid, ctx.orgId, caseId, input.action.trim(),
        JSON.stringify({ ...(input.detail ?? {}), ...(input.note ? { note: input.note } : {}) }),
        actorId(ctx), actorLabel(ctx)],
    );
    await appendAuditIn(db, {
      actor: ctx.principal ?? { label: "darkwatch" },
      action: "darkwatch.case.response", resourceType: "darkwatch_case", resourceId: caseId,
      outcome: "success", metadata: { action: input.action.trim() },
    });
    return toEvent(row);
  });
}
