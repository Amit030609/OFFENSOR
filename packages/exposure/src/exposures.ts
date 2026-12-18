/**
 * Exposures — a prioritised, lifecycle-tracked finding on a surface asset.
 * This file holds the record model and the append-only event trail. The
 * explainable scoring and the CTEM lifecycle state machine build on these in
 * M10.2.
 */
import { type Principal, type TenantContext, ValidationError, NotFoundError } from "@offensor/platform-core";
import { withTenant } from "@offensor/data";
import { appendAuditIn } from "@offensor/audit";
import { ExposureId, ExposureEventId } from "./ids.js";
import {
  type Exposure, type ExposureCategory, type ExposureEvent, type ExposureEventKind,
  type LifecycleState, type ValidationStatus, type Severity, type Confidence, type PriorityFactors,
  EXPOSURE_CATEGORIES, SEVERITIES,
} from "./types.js";

type Ctx = TenantContext & { principal?: Principal };
const actorId = (ctx: Ctx) => (ctx.principal ? String(ctx.principal.id) : null);
const actorLabel = (ctx: Ctx) => (ctx.principal ? ctx.principal.label : "exposure-engine");
const actor = (ctx: Ctx): Principal => ctx.principal ?? { kind: "service", id: "exposure", label: "exposure-engine" };

interface Row {
  id: string; surface_asset_id: string; title: string; category: ExposureCategory; severity: Severity;
  lifecycle_state: LifecycleState; validation_status: ValidationStatus; priority_score: number;
  factors: unknown; confidence: Confidence; internet_exposed: boolean; kev: boolean; cve: string | null;
  evidence: unknown; remediation_item_id: string | null; first_seen_at: string; last_seen_at: string;
  resolved_at: string | null; returned_count: number; simulated: boolean; created_at: string; updated_at: string;
}
const COLS = `id, surface_asset_id, title, category, severity, lifecycle_state, validation_status, priority_score,
  factors, confidence, internet_exposed, kev, cve, evidence, remediation_item_id, first_seen_at, last_seen_at,
  resolved_at, returned_count, simulated, created_at, updated_at`;

function obj(v: unknown): Record<string, unknown> { return v && typeof v === "object" ? v as Record<string, unknown> : {}; }

export function toExposure(r: Row): Exposure {
  return {
    id: r.id, surfaceAssetId: r.surface_asset_id, title: r.title, category: r.category, severity: r.severity,
    lifecycleState: r.lifecycle_state, validationStatus: r.validation_status, priorityScore: r.priority_score,
    factors: obj(r.factors) as PriorityFactors, confidence: r.confidence, internetExposed: r.internet_exposed, kev: r.kev,
    ...(r.cve ? { cve: r.cve } : {}),
    evidence: obj(r.evidence),
    ...(r.remediation_item_id ? { remediationItemId: r.remediation_item_id } : {}),
    firstSeenAt: r.first_seen_at, lastSeenAt: r.last_seen_at,
    ...(r.resolved_at ? { resolvedAt: r.resolved_at } : {}),
    returnedCount: r.returned_count, simulated: r.simulated, createdAt: r.created_at, updatedAt: r.updated_at,
  };
}

async function recordEventIn(
  db: Parameters<Parameters<typeof withTenant>[1]>[0],
  ctx: Ctx, orgId: string, exposureId: string, kind: ExposureEventKind,
  detail: Record<string, unknown> = {}, fromState?: string, toState?: string,
): Promise<void> {
  await db.query(
    `INSERT INTO exposure_events (id, org_id, exposure_id, kind, from_state, to_state, detail, actor_id, actor_label)
     VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8,$9)`,
    [ExposureEventId.generate(), orgId, exposureId, kind, fromState ?? null, toState ?? null,
     JSON.stringify(detail), actorId(ctx), actorLabel(ctx)],
  );
}

export interface UpsertExposureInput {
  surfaceAssetId: string;
  title: string;
  category: ExposureCategory;
  severity?: Severity;
  confidence?: Confidence;
  internetExposed?: boolean;
  kev?: boolean;
  cve?: string;
  evidence?: Record<string, unknown>;
  simulated?: boolean;
}

/**
 * Record an exposure, or refresh an existing one (unique by asset+category+cve).
 * If a previously-resolved exposure reappears, it is marked `returned` and its
 * returned_count is incremented — this is how "has the exposure come back?" is
 * answered. Returns the exposure and whether it was newly discovered or returned.
 */
export async function upsertExposure(ctx: Ctx, input: UpsertExposureInput): Promise<{ exposure: Exposure; isNew: boolean; returned: boolean }> {
  if (!EXPOSURE_CATEGORIES.includes(input.category)) throw new ValidationError("unknown category", { safeMessage: "unknown exposure category" });
  if (input.severity && !SEVERITIES.includes(input.severity)) throw new ValidationError("unknown severity", { safeMessage: "unknown severity" });
  if (!input.title || !input.title.trim()) throw new ValidationError("title required", { safeMessage: "a title is required" });
  return withTenant(ctx, async (db) => {
    const asset = await db.maybeOne<{ id: string; simulated: boolean }>(`SELECT id, simulated FROM surface_assets WHERE id = $1`, [input.surfaceAssetId]);
    if (!asset) throw new NotFoundError("surface asset not found");
    const existing = await db.maybeOne<Row>(
      `SELECT ${COLS} FROM exposures WHERE surface_asset_id = $1 AND category = $2 AND cve IS NOT DISTINCT FROM $3`,
      [input.surfaceAssetId, input.category, input.cve ?? null],
    );
    if (existing) {
      const wasResolved = existing.resolved_at !== null || existing.lifecycle_state === "verified";
      const row = await db.one<Row>(
        `UPDATE exposures
         SET last_seen_at = now(),
             severity = $2, confidence = $3, internet_exposed = $4, kev = $5,
             evidence = $6::jsonb,
             lifecycle_state = CASE WHEN $7 THEN 'returned' ELSE lifecycle_state END,
             resolved_at = CASE WHEN $7 THEN NULL ELSE resolved_at END,
             returned_count = returned_count + CASE WHEN $7 THEN 1 ELSE 0 END,
             updated_at = now()
         WHERE id = $1 RETURNING ${COLS}`,
        [existing.id, input.severity ?? existing.severity, input.confidence ?? existing.confidence,
         input.internetExposed ?? existing.internet_exposed, input.kev ?? existing.kev,
         JSON.stringify(input.evidence ?? obj(existing.evidence)), wasResolved],
      );
      if (wasResolved) {
        await recordEventIn(db, ctx, ctx.orgId, existing.id, "returned", { note: "exposure reappeared after being resolved" }, existing.lifecycle_state, "returned");
        await appendAuditIn(db, { actor: actor(ctx), action: "exposure.returned", resourceType: "exposure", resourceId: existing.id, outcome: "success", metadata: { category: input.category } });
      }
      return { exposure: toExposure(row), isNew: false, returned: wasResolved };
    }
    const id = ExposureId.generate();
    const row = await db.one<Row>(
      `INSERT INTO exposures (id, org_id, surface_asset_id, title, category, severity, confidence, internet_exposed, kev, cve, evidence, simulated)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11::jsonb,$12)
       RETURNING ${COLS}`,
      [id, ctx.orgId, input.surfaceAssetId, input.title.trim(), input.category, input.severity ?? "medium",
       input.confidence ?? "medium", input.internetExposed ?? true, input.kev ?? false, input.cve ?? null,
       JSON.stringify(input.evidence ?? {}), input.simulated ?? asset.simulated],
    );
    await recordEventIn(db, ctx, ctx.orgId, id, "discovered", { category: input.category, severity: input.severity ?? "medium" }, undefined, "discovered");
    await appendAuditIn(db, { actor: actor(ctx), action: "exposure.discovered", resourceType: "exposure", resourceId: id, outcome: "success", metadata: { category: input.category } });
    return { exposure: toExposure(row), isNew: true, returned: false };
  });
}

export interface ExposureFilter {
  lifecycleState?: LifecycleState;
  severity?: Severity;
  surfaceAssetId?: string;
  category?: ExposureCategory;
  limit?: number;
}

export async function listExposures(ctx: Ctx, filter: ExposureFilter = {}): Promise<Exposure[]> {
  return withTenant(ctx, async (db) => {
    const clauses: string[] = [];
    const params: unknown[] = [];
    if (filter.lifecycleState) { params.push(filter.lifecycleState); clauses.push(`lifecycle_state = $${params.length}`); }
    if (filter.severity) { params.push(filter.severity); clauses.push(`severity = $${params.length}`); }
    if (filter.surfaceAssetId) { params.push(filter.surfaceAssetId); clauses.push(`surface_asset_id = $${params.length}`); }
    if (filter.category) { params.push(filter.category); clauses.push(`category = $${params.length}`); }
    const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
    const limit = Math.min(Math.max(filter.limit ?? 500, 1), 1000);
    const rows = await db.query<Row>(`SELECT ${COLS} FROM exposures ${where} ORDER BY priority_score DESC, last_seen_at DESC LIMIT ${limit}`, params);
    return rows.map(toExposure);
  });
}

export async function getExposure(ctx: Ctx, id: string): Promise<Exposure> {
  return withTenant(ctx, async (db) => getExposureIn(db, id));
}

/** Load an exposure within an existing tenant session (so it sees uncommitted writes in the same transaction). */
export async function getExposureIn(db: Parameters<Parameters<typeof withTenant>[1]>[0], id: string): Promise<Exposure> {
  const row = await db.maybeOne<Row>(`SELECT ${COLS} FROM exposures WHERE id = $1`, [id]);
  if (!row) throw new NotFoundError("exposure not found");
  return toExposure(row);
}

export async function listExposureEvents(ctx: Ctx, exposureId: string): Promise<ExposureEvent[]> {
  return withTenant(ctx, async (db) => {
    const rows = await db.query<{ id: string; exposure_id: string; kind: ExposureEventKind; from_state: string | null; to_state: string | null; detail: unknown; actor_id: string | null; actor_label: string | null; at: string }>(
      `SELECT id, exposure_id, kind, from_state, to_state, detail, actor_id, actor_label, at
       FROM exposure_events WHERE exposure_id = $1 ORDER BY at ASC`,
      [exposureId],
    );
    return rows.map((r) => ({
      id: r.id, exposureId: r.exposure_id, kind: r.kind,
      ...(r.from_state ? { fromState: r.from_state } : {}),
      ...(r.to_state ? { toState: r.to_state } : {}),
      detail: obj(r.detail),
      ...(r.actor_id ? { actorId: r.actor_id } : {}),
      ...(r.actor_label ? { actorLabel: r.actor_label } : {}),
      at: r.at,
    }));
  });
}

/** Add a free-text note to an exposure's append-only trail. */
export async function addExposureNote(ctx: Ctx, exposureId: string, note: string): Promise<void> {
  if (!note || !note.trim()) throw new ValidationError("note required", { safeMessage: "a note is required" });
  await withTenant(ctx, async (db) => {
    const existing = await db.maybeOne<{ id: string }>(`SELECT id FROM exposures WHERE id = $1`, [exposureId]);
    if (!existing) throw new NotFoundError("exposure not found");
    await recordEventIn(db, ctx, ctx.orgId, exposureId, "note", { note: note.trim() });
  });
}

export { recordEventIn };
