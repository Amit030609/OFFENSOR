/**
 * Organisation repository. Provisioning a new organisation is a CONTROL-PLANE
 * action (a new tenant cannot create the org it will be scoped to), so creation
 * runs on the owner role via withAdmin(). Reading an organisation is tenant
 * scoped: a tenant can only ever see its own org row (RLS).
 */

import { OrgId, type OrgId as OrgIdT, type TenantContext } from "@offensor/platform-core";
import { withAdmin, withTenant } from "../tenant-db.js";

export type OrgStatus = "active" | "suspended" | "closed";

export interface Organization {
  id: OrgIdT;
  name: string;
  slug: string;
  status: OrgStatus;
  created_at: string;
  updated_at: string;
}

interface OrgRow {
  id: string;
  name: string;
  slug: string;
  status: OrgStatus;
  created_at: Date;
  updated_at: Date;
}

function toOrg(r: OrgRow): Organization {
  return {
    id: OrgId.from(r.id),
    name: r.name,
    slug: r.slug,
    status: r.status,
    created_at: r.created_at.toISOString(),
    updated_at: r.updated_at.toISOString(),
  };
}

export interface CreateOrganizationInput {
  name: string;
  slug: string;
}

/** Provision a new organisation (control plane / owner role). */
export async function createOrganization(input: CreateOrganizationInput): Promise<Organization> {
  const id = OrgId.generate();
  return withAdmin(async (db) => {
    const row = await db.one<OrgRow>(
      `INSERT INTO organizations (id, name, slug)
       VALUES ($1, $2, $3)
       RETURNING id, name, slug, status, created_at, updated_at`,
      [id, input.name, input.slug],
    );
    return toOrg(row);
  });
}

/** Read the caller's own organisation. Returns null if not visible/does not exist. */
export async function getOwnOrganization(ctx: TenantContext): Promise<Organization | null> {
  return withTenant(ctx, async (db) => {
    const row = await db.maybeOne<OrgRow>(
      `SELECT id, name, slug, status, created_at, updated_at FROM organizations`,
    );
    return row ? toOrg(row) : null;
  });
}

/** Update the caller's own organisation name. Tenant scoped. */
export async function renameOrganization(ctx: TenantContext, name: string): Promise<Organization | null> {
  return withTenant(ctx, async (db) => {
    const row = await db.maybeOne<OrgRow>(
      `UPDATE organizations SET name = $1
       RETURNING id, name, slug, status, created_at, updated_at`,
      [name],
    );
    return row ? toOrg(row) : null;
  });
}
