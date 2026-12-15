/**
 * @offensor/assets — the shared asset inventory used by every product.
 *
 * Assets are the systems, identities, cloud accounts, repositories, OT devices
 * and AI agents that assessments run against and that findings reference. All
 * access is tenant-scoped via withTenant(), so Row-Level Security guarantees a
 * tenant can only ever see or modify its own assets.
 */

import {
  AssetId,
  type AssetId as AssetIdT,
  type WorkspaceId as WorkspaceIdT,
  type OrgId as OrgIdT,
  type TenantContext,
  NotFoundError,
} from "@offensor/platform-core";
import { withTenant } from "@offensor/data";

export const ASSET_KINDS = [
  "host",
  "web_app",
  "api",
  "cloud_account",
  "identity",
  "repository",
  "ot_device",
  "ai_agent",
  "data_store",
  "other",
] as const;
export type AssetKind = (typeof ASSET_KINDS)[number];

export type AssetClassification = "public" | "internal" | "confidential" | "restricted";
export type AssetStatus = "active" | "archived";

export interface Asset {
  id: AssetIdT;
  orgId: OrgIdT;
  workspaceId: WorkspaceIdT | null;
  kind: AssetKind;
  name: string;
  identifier: string;
  classification: AssetClassification;
  status: AssetStatus;
  metadata: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

interface AssetRow {
  id: string;
  org_id: string;
  workspace_id: string | null;
  kind: AssetKind;
  name: string;
  identifier: string;
  classification: AssetClassification;
  status: AssetStatus;
  metadata: Record<string, unknown>;
  created_at: Date;
  updated_at: Date;
}

function toAsset(r: AssetRow): Asset {
  return {
    id: r.id as AssetIdT,
    orgId: r.org_id as OrgIdT,
    workspaceId: (r.workspace_id as WorkspaceIdT | null) ?? null,
    kind: r.kind,
    name: r.name,
    identifier: r.identifier,
    classification: r.classification,
    status: r.status,
    metadata: r.metadata,
    createdAt: r.created_at.toISOString(),
    updatedAt: r.updated_at.toISOString(),
  };
}

const COLS =
  "id, org_id, workspace_id, kind, name, identifier, classification, status, metadata, created_at, updated_at";

export interface CreateAssetInput {
  kind: AssetKind;
  name: string;
  identifier: string;
  classification?: AssetClassification;
  workspaceId?: WorkspaceIdT;
  metadata?: Record<string, unknown>;
}

export async function createAsset(ctx: TenantContext, input: CreateAssetInput): Promise<Asset> {
  const id = AssetId.generate();
  return withTenant(ctx, async (db) => {
    const row = await db.one<AssetRow>(
      `INSERT INTO assets (id, org_id, workspace_id, kind, name, identifier, classification, metadata)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb)
       RETURNING ${COLS}`,
      [
        id,
        ctx.orgId,
        input.workspaceId ?? null,
        input.kind,
        input.name,
        input.identifier,
        input.classification ?? "internal",
        JSON.stringify(input.metadata ?? {}),
      ],
    );
    return toAsset(row);
  });
}

export interface AssetFilter {
  kind?: AssetKind;
  status?: AssetStatus;
  workspaceId?: WorkspaceIdT;
}

export async function listAssets(ctx: TenantContext, filter: AssetFilter = {}): Promise<Asset[]> {
  return withTenant(ctx, async (db) => {
    const clauses: string[] = [];
    const params: unknown[] = [];
    if (filter.kind) {
      params.push(filter.kind);
      clauses.push(`kind = $${params.length}`);
    }
    if (filter.status) {
      params.push(filter.status);
      clauses.push(`status = $${params.length}`);
    }
    if (filter.workspaceId) {
      params.push(filter.workspaceId);
      clauses.push(`workspace_id = $${params.length}`);
    }
    const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
    const rows = await db.query<AssetRow>(
      `SELECT ${COLS} FROM assets ${where} ORDER BY created_at`,
      params,
    );
    return rows.map(toAsset);
  });
}

export async function getAsset(ctx: TenantContext, id: AssetIdT): Promise<Asset | null> {
  return withTenant(ctx, async (db) => {
    const row = await db.maybeOne<AssetRow>(`SELECT ${COLS} FROM assets WHERE id = $1`, [id]);
    return row ? toAsset(row) : null;
  });
}

export interface UpdateAssetInput {
  name?: string;
  classification?: AssetClassification;
  metadata?: Record<string, unknown>;
}

export async function updateAsset(
  ctx: TenantContext,
  id: AssetIdT,
  patch: UpdateAssetInput,
): Promise<Asset> {
  return withTenant(ctx, async (db) => {
    const sets: string[] = [];
    const params: unknown[] = [];
    if (patch.name !== undefined) {
      params.push(patch.name);
      sets.push(`name = $${params.length}`);
    }
    if (patch.classification !== undefined) {
      params.push(patch.classification);
      sets.push(`classification = $${params.length}`);
    }
    if (patch.metadata !== undefined) {
      params.push(JSON.stringify(patch.metadata));
      sets.push(`metadata = $${params.length}::jsonb`);
    }
    if (sets.length === 0) {
      const current = await db.maybeOne<AssetRow>(`SELECT ${COLS} FROM assets WHERE id = $1`, [id]);
      if (!current) throw new NotFoundError("asset not found");
      return toAsset(current);
    }
    params.push(id);
    const row = await db.maybeOne<AssetRow>(
      `UPDATE assets SET ${sets.join(", ")} WHERE id = $${params.length} RETURNING ${COLS}`,
      params,
    );
    if (!row) throw new NotFoundError("asset not found");
    return toAsset(row);
  });
}

export async function archiveAsset(ctx: TenantContext, id: AssetIdT): Promise<Asset> {
  return withTenant(ctx, async (db) => {
    const row = await db.maybeOne<AssetRow>(
      `UPDATE assets SET status = 'archived' WHERE id = $1 RETURNING ${COLS}`,
      [id],
    );
    if (!row) throw new NotFoundError("asset not found");
    return toAsset(row);
  });
}
