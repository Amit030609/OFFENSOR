/**
 * Workspace repository. All operations are tenant scoped via withTenant(); the
 * database's RLS guarantees a caller can only ever see or modify workspaces
 * belonging to its own organisation, regardless of the SQL issued.
 */

import {
  WorkspaceId,
  type WorkspaceId as WorkspaceIdT,
  type OrgId as OrgIdT,
  type TenantContext,
} from "@offensor/platform-core";
import { withTenant } from "../tenant-db.js";

export interface Workspace {
  id: WorkspaceIdT;
  org_id: OrgIdT;
  name: string;
  slug: string;
  created_at: string;
  updated_at: string;
}

interface WorkspaceRow {
  id: string;
  org_id: string;
  name: string;
  slug: string;
  created_at: Date;
  updated_at: Date;
}

function toWorkspace(r: WorkspaceRow): Workspace {
  return {
    id: r.id as WorkspaceIdT,
    org_id: r.org_id as OrgIdT,
    name: r.name,
    slug: r.slug,
    created_at: r.created_at.toISOString(),
    updated_at: r.updated_at.toISOString(),
  };
}

export interface CreateWorkspaceInput {
  name: string;
  slug: string;
}

export async function createWorkspace(
  ctx: TenantContext,
  input: CreateWorkspaceInput,
): Promise<Workspace> {
  const id = WorkspaceId.generate();
  return withTenant(ctx, async (db) => {
    // org_id is bound from the tenant context; RLS WITH CHECK rejects any
    // attempt to insert into another tenant.
    const row = await db.one<WorkspaceRow>(
      `INSERT INTO workspaces (id, org_id, name, slug)
       VALUES ($1, $2, $3, $4)
       RETURNING id, org_id, name, slug, created_at, updated_at`,
      [id, ctx.orgId, input.name, input.slug],
    );
    return toWorkspace(row);
  });
}

export async function listWorkspaces(ctx: TenantContext): Promise<Workspace[]> {
  return withTenant(ctx, async (db) => {
    const rows = await db.query<WorkspaceRow>(
      `SELECT id, org_id, name, slug, created_at, updated_at
       FROM workspaces ORDER BY created_at`,
    );
    return rows.map(toWorkspace);
  });
}

export async function getWorkspace(
  ctx: TenantContext,
  id: WorkspaceIdT,
): Promise<Workspace | null> {
  return withTenant(ctx, async (db) => {
    const row = await db.maybeOne<WorkspaceRow>(
      `SELECT id, org_id, name, slug, created_at, updated_at
       FROM workspaces WHERE id = $1`,
      [id],
    );
    return row ? toWorkspace(row) : null;
  });
}
