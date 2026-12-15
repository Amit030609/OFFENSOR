/**
 * Authorization = RBAC gate AND ABAC constraints. A request is allowed only if
 * the subject's role grants the `resource:action` permission AND the ABAC
 * policies (baseline + any supplied) do not deny and do allow (default-deny).
 * This is the single decision point the whole platform calls.
 */

import { PermissionDeniedError } from "@offensor/platform-core";
import { can } from "./rbac.js";
import {
  evaluate,
  BASELINE_POLICIES,
  type AbacPolicy,
  type AccessRequest,
  type Decision,
  type Subject,
  type Resource,
} from "./abac.js";

export interface AuthzResult {
  allowed: boolean;
  /** "rbac" when RBAC blocked it, otherwise the ABAC policy id / "default-deny". */
  by: string;
  reason?: string;
}

/**
 * When RBAC grants the permission, an "allow" baseline is appended so that a
 * request passing RBAC and tripping no deny policy is permitted (rather than
 * failing the ABAC default-deny). Callers can still pass restrictive deny
 * policies which win via deny-overrides.
 */
export function check(
  subject: Subject,
  action: string,
  resource: Resource,
  extraPolicies: readonly AbacPolicy[] = [],
): AuthzResult {
  const permission = `${resource.type}:${action}`;
  if (!can(subject.roles, permission)) {
    return { allowed: false, by: "rbac", reason: `role lacks ${permission}` };
  }

  const req: AccessRequest = { subject, action, resource };
  const rbacAllow: AbacPolicy = {
    id: "rbac-granted",
    effect: "allow",
    reason: `role grants ${permission}`,
    when: () => true,
  };
  const policies: AbacPolicy[] = [...BASELINE_POLICIES, ...extraPolicies, rbacAllow];
  const decision: Decision = evaluate(policies, req);
  return { allowed: decision.allowed, by: decision.by, ...(decision.reason ? { reason: decision.reason } : {}) };
}

/** Throw PermissionDeniedError unless allowed. */
export function authorize(
  subject: Subject,
  action: string,
  resource: Resource,
  extraPolicies: readonly AbacPolicy[] = [],
): void {
  const result = check(subject, action, resource, extraPolicies);
  if (!result.allowed) {
    throw new PermissionDeniedError(`denied ${resource.type}:${action}`, {
      by: result.by,
      ...(result.reason ? { reason: result.reason } : {}),
    });
  }
}
