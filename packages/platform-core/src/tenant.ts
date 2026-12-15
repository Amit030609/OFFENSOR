/**
 * Tenant context — the scoping that every data access and authorization
 * decision is made within. `orgId` is the hard tenant boundary and is what the
 * database's Row-Level Security policies key on. `workspaceId` is a softer
 * sub-division inside an organisation.
 */

import type { OrgId, WorkspaceId, UserId } from "./ids.js";

export type PrincipalKind = "user" | "service";

/** The authenticated subject acting in a request. */
export interface Principal {
  readonly kind: PrincipalKind;
  readonly id: UserId | string;
  /** Display label for audit logs (email for users, name for services). */
  readonly label: string;
}

/** The tenant boundary a unit of work runs within. */
export interface TenantContext {
  readonly orgId: OrgId;
  readonly workspaceId?: WorkspaceId;
}

export function tenant(orgId: OrgId, workspaceId?: WorkspaceId): TenantContext {
  return workspaceId ? { orgId, workspaceId } : { orgId };
}

/** True when two contexts share the same hard tenant boundary. */
export function sameTenant(a: TenantContext, b: TenantContext): boolean {
  return a.orgId === b.orgId;
}
