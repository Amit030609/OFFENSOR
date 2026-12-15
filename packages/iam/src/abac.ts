/**
 * Attribute-Based Access Control.
 *
 * ABAC evaluates policies over the attributes of the subject, the resource and
 * the request context — expressing rules RBAC cannot, such as "an analyst may
 * read an asset only if its data classification is at or below their clearance
 * and it lives in a workspace they are assigned to". Evaluation is
 * DENY-OVERRIDES with a DEFAULT-DENY: an explicit deny always wins, and a
 * request allowed by nothing is denied.
 */

import type { Role } from "./rbac.js";

export type Classification = "public" | "internal" | "confidential" | "restricted";
export const CLASSIFICATION_ORDER: Record<Classification, number> = {
  public: 0,
  internal: 1,
  confidential: 2,
  restricted: 3,
};

export interface Subject {
  userId: string;
  orgId: string;
  roles: readonly Role[];
  /** Arbitrary attributes, e.g. clearance, assigned workspace ids. */
  attributes: Readonly<Record<string, unknown>>;
}

export interface Resource {
  type: string;
  /** e.g. orgId, workspaceId, classification, ownerId. */
  attributes: Readonly<Record<string, unknown>>;
}

export interface AccessRequest {
  subject: Subject;
  action: string;
  resource: Resource;
}

export type Effect = "allow" | "deny";

export interface AbacPolicy {
  id: string;
  effect: Effect;
  /** Applies only when this returns true. */
  when: (req: AccessRequest) => boolean;
  /** Optional human-readable reason, surfaced in decisions. */
  reason?: string;
}

export interface Decision {
  allowed: boolean;
  /** Policy id that determined the outcome, or "default-deny". */
  by: string;
  reason?: string;
}

/**
 * Evaluate deny-overrides: any matching deny → denied; else any matching allow
 * → allowed; else default deny.
 */
export function evaluate(policies: readonly AbacPolicy[], req: AccessRequest): Decision {
  let allow: AbacPolicy | undefined;
  for (const p of policies) {
    let hit = false;
    try {
      hit = p.when(req);
    } catch {
      hit = false;
    }
    if (!hit) continue;
    if (p.effect === "deny") {
      return { allowed: false, by: p.id, ...(p.reason ? { reason: p.reason } : {}) };
    }
    if (!allow) allow = p;
  }
  if (allow) return { allowed: true, by: allow.id, ...(allow.reason ? { reason: allow.reason } : {}) };
  return { allowed: false, by: "default-deny" };
}

// ---- reusable condition helpers -------------------------------------------

export const attr = {
  /** resource attribute equals value */
  resourceEq(key: string, value: unknown) {
    return (req: AccessRequest) => req.resource.attributes[key] === value;
  },
  /** subject attribute equals value */
  subjectEq(key: string, value: unknown) {
    return (req: AccessRequest) => req.subject.attributes[key] === value;
  },
  action(...actions: string[]) {
    return (req: AccessRequest) => actions.includes(req.action);
  },
  resourceType(...types: string[]) {
    return (req: AccessRequest) => types.includes(req.resource.type);
  },
};

/** Compose predicates with logical AND. */
export function all(...preds: Array<(req: AccessRequest) => boolean>) {
  return (req: AccessRequest) => preds.every((p) => p(req));
}
export function any(...preds: Array<(req: AccessRequest) => boolean>) {
  return (req: AccessRequest) => preds.some((p) => p(req));
}

/**
 * Baseline platform policies, applied everywhere:
 *  - hard tenant boundary: deny if resource.orgId is present and != subject.orgId
 *  - clearance: deny reading a classified resource above the subject's clearance
 */
export const BASELINE_POLICIES: AbacPolicy[] = [
  {
    id: "deny-cross-tenant",
    effect: "deny",
    reason: "resource belongs to another organisation",
    when: (req) => {
      const resOrg = req.resource.attributes.orgId;
      return typeof resOrg === "string" && resOrg !== req.subject.orgId;
    },
  },
  {
    id: "deny-above-clearance",
    effect: "deny",
    reason: "resource classification exceeds subject clearance",
    when: (req) => {
      const cls = req.resource.attributes.classification as Classification | undefined;
      if (!cls || !(cls in CLASSIFICATION_ORDER)) return false;
      const clearance = (req.subject.attributes.clearance as Classification | undefined) ?? "internal";
      return CLASSIFICATION_ORDER[cls] > (CLASSIFICATION_ORDER[clearance] ?? 1);
    },
  },
];
