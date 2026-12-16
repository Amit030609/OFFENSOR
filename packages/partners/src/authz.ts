/**
 * Cross-tenant authorization layer — the single gate in front of every partner
 * access to a customer. Nothing in this package reads customer data without
 * first passing a check here.
 *
 * Guarantees enforced:
 *   - An ACTIVE partner link must exist (no link => no access of any kind).
 *   - For DATA access, an ACTIVE, non-expired delegation must match the exact
 *     (partner user, product, resource, action). Read and write are distinct
 *     actions, so a read grant never authorizes a write.
 *   - Sovereign-governed environments (air-gapped / self-hosted) are treated as
 *     separate boundaries: portfolio/delegation here does NOT authorize serving
 *     their data through the central control plane.
 *   - Lookups run in the PARTNER's own RLS context, so a partner can only ever
 *     match links/delegations that concern itself — it cannot authorize against
 *     another partner's relationships by passing different ids.
 */
import { type OrgId, PermissionDeniedError } from "@offensor/platform-core";
import { withTenant } from "@offensor/data";
import { type DelegationAction } from "./delegations.js";

export interface PartnerAccessRequest {
  partnerOrgId: OrgId;
  partnerUserId?: string;
  customerOrgId: string;
  product: string;
  resourceId?: string;
  action: DelegationAction;
}

export interface GrantedAccess {
  delegationId: string;
  product: string;
  resourceId: string | null;
  actions: DelegationAction[];
  expiresAt: string | null;
}

/** True iff there is an ACTIVE link between this partner and this customer. */
export async function partnerLinkActive(partnerOrgId: OrgId, customerOrgId: string): Promise<boolean> {
  return withTenant({ orgId: partnerOrgId }, async (db) => {
    const row = await db.maybeOne<{ id: string }>(
      `SELECT id FROM partner_links
       WHERE partner_org_id = $1 AND customer_org_id = $2 AND status = 'active'`,
      [partnerOrgId, customerOrgId],
    );
    return !!row;
  });
}

/**
 * If the customer runs in a separately-governed Sovereign environment
 * (air-gapped or self-hosted), the central control plane must not serve its
 * data to partners. Returns the blocking deployment model, or null.
 * Read in the CUSTOMER's RLS context purely as an internal boundary check.
 */
export async function sovereignBoundaryBlock(customerOrgId: string): Promise<string | null> {
  return withTenant({ orgId: customerOrgId as OrgId }, async (db) => {
    const row = await db.maybeOne<{ deployment_model: string }>(
      `SELECT deployment_model FROM residency_profiles WHERE org_id = $1`,
      [customerOrgId],
    );
    if (row && (row.deployment_model === "air_gapped" || row.deployment_model === "self_hosted")) {
      return row.deployment_model;
    }
    return null;
  });
}

/**
 * Authorize a partner's request to access a customer's DATA. Throws
 * PermissionDeniedError unless a matching active delegation exists behind an
 * active link, and the customer is not in a separately-governed environment.
 * Returns the granting delegation on success.
 */
export async function authorizePartnerAccess(req: PartnerAccessRequest): Promise<GrantedAccess> {
  if (!req.customerOrgId || req.customerOrgId === req.partnerOrgId) {
    throw new PermissionDeniedError("invalid customer organisation");
  }

  // 1) Active link (defense in depth: a delegation without a live link is void).
  if (!(await partnerLinkActive(req.partnerOrgId, req.customerOrgId))) {
    throw new PermissionDeniedError("no active partner link for this customer");
  }

  // 2) Sovereign boundary: do not serve air-gapped / self-hosted data.
  const blocked = await sovereignBoundaryBlock(req.customerOrgId);
  if (blocked) {
    throw new PermissionDeniedError("customer runs a separately-governed Sovereign environment", { deploymentModel: blocked });
  }

  // 3) A matching ACTIVE, non-expired delegation covering this exact request.
  //    Queried in the partner's own RLS context, so only the partner's own
  //    delegations are even visible. partner_user_id NULL = org-wide grant;
  //    product '*' = any product; resource_id NULL = any resource of that product.
  const granted = await withTenant({ orgId: req.partnerOrgId }, async (db) => {
    return db.maybeOne<{ id: string; product: string; resource_id: string | null; actions: unknown; expires_at: string | null }>(
      `SELECT id, product, resource_id, actions, expires_at
         FROM access_delegations
        WHERE partner_org_id = $1
          AND customer_org_id = $2
          AND status = 'active'
          AND (partner_user_id IS NULL OR partner_user_id = $3)
          AND (product = $4 OR product = '*')
          AND (resource_id IS NULL OR resource_id = $5)
          AND actions @> $6::jsonb
          AND (expires_at IS NULL OR expires_at > now())
        ORDER BY (resource_id IS NOT NULL) DESC, granted_at DESC
        LIMIT 1`,
      [req.partnerOrgId, req.customerOrgId, req.partnerUserId ?? null,
        req.product, req.resourceId ?? null, JSON.stringify([req.action])],
    );
  });

  if (!granted) {
    throw new PermissionDeniedError("no active delegation authorises this access", {
      product: req.product, action: req.action, ...(req.resourceId ? { resourceId: req.resourceId } : {}),
    });
  }

  const actions = Array.isArray(granted.actions) ? (granted.actions as DelegationAction[]) : [];
  return {
    delegationId: granted.id,
    product: granted.product,
    resourceId: granted.resource_id,
    actions,
    expiresAt: granted.expires_at,
  };
}
