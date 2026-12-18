/**
 * Surface assets — the discovered external attack surface. Every asset carries
 * the source that reported it and first/last-seen timestamps, so "when did this
 * appear / when did we last see it" is always answerable. Discovery upserts by
 * (kind, value): re-seeing an asset refreshes last_seen rather than duplicating.
 */
import { type Principal, type TenantContext, ValidationError, NotFoundError } from "@offensor/platform-core";
import { withTenant } from "@offensor/data";
import { SurfaceAssetId } from "./ids.js";
import {
  type SurfaceAsset, type SurfaceAssetKind, type SurfaceAssetState,
  SURFACE_ASSET_KINDS,
} from "./types.js";

type Ctx = TenantContext & { principal?: Principal };

interface Row {
  id: string; scope_id: string | null; kind: SurfaceAssetKind; value: string; label: string | null;
  source_key: string; state: SurfaceAssetState; managed_asset_id: string | null; parent_id: string | null;
  attributes: unknown; first_seen_at: string; last_seen_at: string; simulated: boolean;
  created_at: string; updated_at: string;
}
const COLS = `id, scope_id, kind, value, label, source_key, state, managed_asset_id, parent_id, attributes, first_seen_at, last_seen_at, simulated, created_at, updated_at`;

function toAsset(r: Row): SurfaceAsset {
  return {
    id: r.id,
    ...(r.scope_id ? { scopeId: r.scope_id } : {}),
    kind: r.kind, value: r.value,
    ...(r.label ? { label: r.label } : {}),
    sourceKey: r.source_key, state: r.state,
    ...(r.managed_asset_id ? { managedAssetId: r.managed_asset_id } : {}),
    ...(r.parent_id ? { parentId: r.parent_id } : {}),
    attributes: (r.attributes && typeof r.attributes === "object" ? r.attributes : {}) as Record<string, unknown>,
    firstSeenAt: r.first_seen_at, lastSeenAt: r.last_seen_at, simulated: r.simulated,
    createdAt: r.created_at, updatedAt: r.updated_at,
  };
}

export interface UpsertSurfaceAssetInput {
  kind: SurfaceAssetKind;
  value: string;
  label?: string;
  sourceKey: string;
  scopeId?: string;
  parentId?: string;
  attributes?: Record<string, unknown>;
  simulated?: boolean;
}

/**
 * Insert a discovered asset, or refresh last_seen + attributes if already known.
 * Returns the asset and whether it was newly discovered.
 */
export async function upsertSurfaceAsset(ctx: Ctx, input: UpsertSurfaceAssetInput): Promise<{ asset: SurfaceAsset; isNew: boolean }> {
  if (!SURFACE_ASSET_KINDS.includes(input.kind)) throw new ValidationError("unknown surface kind", { safeMessage: "unknown asset kind" });
  if (!input.value || !input.value.trim()) throw new ValidationError("value required", { safeMessage: "an asset value is required" });
  const value = input.value.trim().toLowerCase();
  return withTenant(ctx, async (db) => {
    const existing = await db.maybeOne<Row>(`SELECT ${COLS} FROM surface_assets WHERE kind = $1 AND value = $2`, [input.kind, value]);
    if (existing) {
      const row = await db.one<Row>(
        `UPDATE surface_assets
         SET last_seen_at = now(),
             attributes = $2::jsonb,
             label = COALESCE($3, label),
             scope_id = COALESCE($4, scope_id),
             parent_id = COALESCE($5, parent_id),
             updated_at = now()
         WHERE id = $1 RETURNING ${COLS}`,
        [existing.id, JSON.stringify(input.attributes ?? existing.attributes ?? {}), input.label ?? null, input.scopeId ?? null, input.parentId ?? null],
      );
      return { asset: toAsset(row), isNew: false };
    }
    const row = await db.one<Row>(
      `INSERT INTO surface_assets (id, org_id, scope_id, kind, value, label, source_key, parent_id, attributes, simulated)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10)
       RETURNING ${COLS}`,
      [SurfaceAssetId.generate(), ctx.orgId, input.scopeId ?? null, input.kind, value, input.label ?? null,
       input.sourceKey, input.parentId ?? null, JSON.stringify(input.attributes ?? {}), input.simulated ?? false],
    );
    return { asset: toAsset(row), isNew: true };
  });
}

export interface SurfaceFilter {
  kind?: SurfaceAssetKind;
  state?: SurfaceAssetState;
  scopeId?: string;
  limit?: number;
}

export async function listSurfaceAssets(ctx: Ctx, filter: SurfaceFilter = {}): Promise<SurfaceAsset[]> {
  return withTenant(ctx, async (db) => {
    const clauses: string[] = [];
    const params: unknown[] = [];
    if (filter.kind) { params.push(filter.kind); clauses.push(`kind = $${params.length}`); }
    if (filter.state) { params.push(filter.state); clauses.push(`state = $${params.length}`); }
    if (filter.scopeId) { params.push(filter.scopeId); clauses.push(`scope_id = $${params.length}`); }
    const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
    const limit = Math.min(Math.max(filter.limit ?? 500, 1), 1000);
    const rows = await db.query<Row>(`SELECT ${COLS} FROM surface_assets ${where} ORDER BY last_seen_at DESC LIMIT ${limit}`, params);
    return rows.map(toAsset);
  });
}

export async function getSurfaceAsset(ctx: Ctx, id: string): Promise<SurfaceAsset> {
  return withTenant(ctx, async (db) => {
    const row = await db.maybeOne<Row>(`SELECT ${COLS} FROM surface_assets WHERE id = $1`, [id]);
    if (!row) throw new NotFoundError("surface asset not found");
    return toAsset(row);
  });
}

/** Children of an asset in the surface relationship graph (e.g. a domain's subdomains). */
export async function childrenOf(ctx: Ctx, id: string): Promise<SurfaceAsset[]> {
  return withTenant(ctx, async (db) => {
    const rows = await db.query<Row>(`SELECT ${COLS} FROM surface_assets WHERE parent_id = $1 ORDER BY kind, value`, [id]);
    return rows.map(toAsset);
  });
}

export interface UpdateSurfaceAssetInput {
  state?: SurfaceAssetState;
  managedAssetId?: string | null;
  label?: string;
}

export async function updateSurfaceAsset(ctx: Ctx, id: string, patch: UpdateSurfaceAssetInput): Promise<SurfaceAsset> {
  return withTenant(ctx, async (db) => {
    const existing = await db.maybeOne<Row>(`SELECT id FROM surface_assets WHERE id = $1`, [id]);
    if (!existing) throw new NotFoundError("surface asset not found");
    const sets: string[] = [];
    const params: unknown[] = [id];
    if (patch.state !== undefined) { params.push(patch.state); sets.push(`state = $${params.length}`); }
    if (patch.managedAssetId !== undefined) { params.push(patch.managedAssetId); sets.push(`managed_asset_id = $${params.length}`); }
    if (patch.label !== undefined) { params.push(patch.label); sets.push(`label = $${params.length}`); }
    if (sets.length === 0) return getSurfaceAsset(ctx, id);
    const row = await db.one<Row>(
      `UPDATE surface_assets SET ${sets.join(", ")}, updated_at = now() WHERE id = $1 RETURNING ${COLS}`,
      params,
    );
    return toAsset(row);
  });
}
