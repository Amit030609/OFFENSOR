/**
 * Role-Based Access Control.
 *
 * Roles are assigned per organisation via org_memberships.role. Each role maps
 * to a set of `resource:action` permissions; `*` is a wildcard for either part.
 * RBAC is the coarse gate — ABAC (see abac.ts) applies finer attribute-based
 * constraints on top. A grant requires BOTH to allow.
 */

export const ROLES = ["owner", "admin", "operator", "analyst", "viewer"] as const;
export type Role = (typeof ROLES)[number];

export function isRole(value: string): value is Role {
  return (ROLES as readonly string[]).includes(value);
}

export type Action = "read" | "create" | "update" | "delete" | "manage" | "run";
/** `${resource}:${action}` | wildcards. */
export type Permission = string;

const ROLE_PERMISSIONS: Record<Role, readonly Permission[]> = {
  owner: ["*:*"],
  admin: [
    "org:read",
    "org:update",
    "workspace:*",
    "member:*",
    "asset:*",
    "assessment:*",
    "arena:*",
    "forecast:*",
    "compliance:*",
    "trust:*",
    "elite:*",
    "labs:*",
    "sovereign:*",
    "partners:*",
    "darkwatch:*",
    "integrations:*",
    "intel:*",
    "command:*",
    "evidence:*",
    "finding:*",
    "exposure:*",
    "audit:read",
    // Data governance: admins configure retention and view the inventory and
    // erasure ledger, but tenant ERASURE is deliberately owner-only (*:*).
    "governance:read",
    "governance:manage",
    "reporting:read",
    "reporting:generate",
    // Organisation administration: manage the org's own members and roles.
    // Owner has this via "*:*"; it is withheld from operator/analyst/viewer.
    "members:read",
    "members:manage",
  ],
  operator: [
    "org:read",
    "workspace:read",
    "asset:*",
    "assessment:read",
    "assessment:create",
    "assessment:update",
    "assessment:run",
    "arena:read",
    "arena:create",
    "arena:update",
    "forecast:read",
    "forecast:create",
    "compliance:read",
    "compliance:create",
    "compliance:update",
    "trust:read",
    "trust:create",
    "trust:update",
    "elite:read",
    "elite:create",
    "elite:update",
    "labs:read",
    "labs:create",
    "labs:update",
    "sovereign:read",
    "sovereign:create",
    "sovereign:update",
    "partners:read",
    "partners:create",
    "partners:update",
    "darkwatch:read",
    "darkwatch:create",
    "darkwatch:update",
    "darkwatch:run",
    "darkwatch:read_sensitive",
    "integrations:read",
    "integrations:create",
    "integrations:update",
    "integrations:run",
    "intel:read",
    "intel:create",
    "command:read",
    "command:create",
    "command:update",
    "exposure:read",
    "exposure:create",
    "exposure:run",
    "exposure:manage",
    "governance:read",
    "reporting:read",
    "reporting:generate",
    "evidence:read",
    "evidence:create",
    "finding:read",
    "finding:create",
    "finding:update",
  ],
  analyst: [
    "org:read",
    "workspace:read",
    "asset:read",
    "assessment:read",
    "arena:read",
    "arena:create",
    "arena:update",
    "forecast:read",
    "forecast:create",
    "compliance:read",
    "compliance:create",
    "trust:read",
    "elite:read",
    "elite:create",
    "labs:read",
    "labs:create",
    "sovereign:read",
    "partners:read",
    "darkwatch:read",
    "darkwatch:create",
    "darkwatch:update",
    "darkwatch:read_sensitive",
    "integrations:read",
    "intel:read",
    "intel:create",
    "command:read",
    "exposure:read",
    "exposure:create",
    "governance:read",
    "reporting:read",
    "reporting:generate",
    "evidence:read",
    "evidence:create",
    "finding:read",
    "finding:create",
  ],
  viewer: [
    "org:read",
    "workspace:read",
    "asset:read",
    "assessment:read",
    "arena:read",
    "forecast:read",
    "compliance:read",
    "trust:read",
    "elite:read",
    "labs:read",
    "sovereign:read",
    "partners:read",
    "darkwatch:read",
    "integrations:read",
    "intel:read",
    "command:read",
    "exposure:read",
    "governance:read",
    "reporting:read",
    "evidence:read",
    "finding:read",
  ],
};

export function permissionsFor(role: Role): readonly Permission[] {
  return ROLE_PERMISSIONS[role];
}

function matches(granted: Permission, required: Permission): boolean {
  if (granted === "*:*") return true;
  const [gRes, gAct] = granted.split(":");
  const [rRes, rAct] = required.split(":");
  const resOk = gRes === "*" || gRes === rRes;
  const actOk = gAct === "*" || gAct === rAct;
  return resOk && actOk;
}

/** Does any of the given roles grant `required` (e.g. "asset:update")? */
export function can(roles: Role | readonly Role[], required: Permission): boolean {
  const list = Array.isArray(roles) ? roles : [roles as Role];
  return list.some((role) => permissionsFor(role).some((g) => matches(g, required)));
}
