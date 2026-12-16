/**
 * Access delegations — the ONLY way a partner gains access to customer tenant
 * DATA (findings, evidence, reports, etc.). A delegation is granted by the
 * customer, is granular (partner org, optional single partner user, product,
 * optional single resource, explicit action set), is revocable immediately and
 * may expire. Read and write actions are separate: a read grant never confers
 * write. Every grant and revoke is written to the customer's append-only audit.
 */
import { type Principal, type TenantContext } from "@offensor/platform-core";
import { withTenant } from "@offensor/data";
import { appendAuditIn } from "@offensor/audit";
import { ValidationError, NotFoundError, PermissionDeniedError } from "@offensor/platform-core";
import { DelegationId } from "./ids.js";

export type DelegationAction = "read" | "export" | "write" | "manage";
export const DELEGATION_ACTIONS: DelegationAction[] = ["read", "export", "write", "manage"];
export type DelegationStatus = "active" | "revoked";

export interface Delegation {
  id: string;
  customerOrgId: string;
  partnerOrgId: string;
  partnerUserId?: string;
  product: string;
  resourceId?: string;
  actions: DelegationAction[];
  status: DelegationStatus;
  grantedBy: string;
  grantedAt: string;
  expiresAt?: string;
  revokedBy?: string;
  revokedAt?: string;
  createdAt: string;
  updatedAt: string;
}

interface Row {
  id: string; customer_org_id: string; partner_org_id: string; partner_user_id: string | null;
  product: string; resource_id: string | null; actions: unknown; status: DelegationStatus;
  granted_by: string; granted_at: string; expires_at: string | null; revoked_by: string | null;
  revoked_at: string | null; created_at: string; updated_at: string;
}
const COLS = `id, customer_org_id, partner_org_id, partner_user_id, product, resource_id,
  actions, status, granted_by, granted_at, expires_at, revoked_by, revoked_at, created_at, updated_at`;

function actionsOf(v: unknown): DelegationAction[] {
  if (!Array.isArray(v)) return [];
  return v.filter((a): a is DelegationAction => typeof a === "string" && (DELEGATION_ACTIONS as string[]).includes(a));
}
function toDelegation(r: Row): Delegation {
  return {
    id: r.id, customerOrgId: r.customer_org_id, partnerOrgId: r.partner_org_id,
    ...(r.partner_user_id ? { partnerUserId: r.partner_user_id } : {}),
    product: r.product,
    ...(r.resource_id ? { resourceId: r.resource_id } : {}),
    actions: actionsOf(r.actions),
    status: r.status, grantedBy: r.granted_by, grantedAt: r.granted_at,
    ...(r.expires_at ? { expiresAt: r.expires_at } : {}),
    ...(r.revoked_by ? { revokedBy: r.revoked_by } : {}),
    ...(r.revoked_at ? { revokedAt: r.revoked_at } : {}),
    createdAt: r.created_at, updatedAt: r.updated_at,
  };
}

type Ctx = TenantContext & { principal?: Principal };
const actorId = (ctx: Ctx) => (ctx.principal ? String(ctx.principal.id) : null);

export interface GrantDelegationInput {
  partnerOrgId: string;
  partnerUserId?: string;
  product: string;
  resourceId?: string;
  actions?: DelegationAction[];
  expiresAt?: string;
}

/**
 * Customer grants a delegation to a linked partner. Requires an ACTIVE link to
 * that partner — a customer cannot delegate to a partner it has not linked, and
 * a partner cannot self-grant (the row is written in the customer's tenant, so
 * app.current_org must be the customer).
 */
export async function grantDelegation(ctx: Ctx, input: GrantDelegationInput): Promise<Delegation> {
  if (!input.partnerOrgId || input.partnerOrgId === ctx.orgId) {
    throw new ValidationError("a distinct partner org id is required", { safeMessage: "a valid partner organisation is required" });
  }
  if (!input.product || input.product.trim() === "") {
    throw new ValidationError("product is required", { safeMessage: "a product is required" });
  }
  const actions = (input.actions && input.actions.length ? input.actions : (["read"] as DelegationAction[]))
    .filter((a) => DELEGATION_ACTIONS.includes(a));
  if (actions.length === 0) {
    throw new ValidationError("at least one valid action is required", { safeMessage: "at least one action is required" });
  }
  let expiresAt: string | null = null;
  if (input.expiresAt) {
    const t = Date.parse(input.expiresAt);
    if (Number.isNaN(t)) throw new ValidationError("expiresAt must be a valid date", { safeMessage: "expiry must be a valid date" });
    if (t <= Date.now()) throw new ValidationError("expiresAt must be in the future", { safeMessage: "expiry must be in the future" });
    expiresAt = new Date(t).toISOString();
  }
  return withTenant(ctx, async (db) => {
    // The grantor must have an ACTIVE link to this partner (checked in the
    // customer's own tenant, so RLS already confines the row to this customer).
    const link = await db.maybeOne<{ id: string }>(
      `SELECT id FROM partner_links
       WHERE customer_org_id = $1 AND partner_org_id = $2 AND status = 'active'`,
      [ctx.orgId, input.partnerOrgId],
    );
    if (!link) {
      throw new PermissionDeniedError("no active partner link for this partner organisation");
    }
    const id = DelegationId.generate();
    const row = await db.one<Row>(
      `INSERT INTO access_delegations
         (id, customer_org_id, partner_org_id, partner_user_id, product, resource_id, actions, granted_by, expires_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8,$9)
       RETURNING ${COLS}`,
      [id, ctx.orgId, input.partnerOrgId, input.partnerUserId ?? null, input.product.trim(),
        input.resourceId ?? null, JSON.stringify(actions), actorId(ctx) ?? "customer", expiresAt],
    );
    await appendAuditIn(db, {
      actor: ctx.principal ?? { label: "partners" },
      action: "partners.delegation.grant",
      resourceType: "access_delegation",
      resourceId: id,
      outcome: "success",
      metadata: { partnerOrgId: input.partnerOrgId, partnerUserId: input.partnerUserId ?? null, product: input.product.trim(), resourceId: input.resourceId ?? null, actions, expiresAt },
    });
    return toDelegation(row);
  });
}

/** Customer revokes a delegation immediately. Only the granting customer may revoke. */
export async function revokeDelegation(ctx: Ctx, delegationId: string): Promise<Delegation> {
  return withTenant(ctx, async (db) => {
    const existing = await db.maybeOne<Row>(`SELECT ${COLS} FROM access_delegations WHERE id = $1 FOR UPDATE`, [delegationId]);
    if (!existing) throw new NotFoundError("delegation not found");
    if (existing.customer_org_id !== ctx.orgId) {
      throw new PermissionDeniedError("only the granting customer can revoke this delegation");
    }
    const row = await db.one<Row>(
      `UPDATE access_delegations SET status = 'revoked', revoked_by = $2, revoked_at = now(), updated_at = now()
       WHERE id = $1 RETURNING ${COLS}`,
      [delegationId, actorId(ctx) ?? "customer"],
    );
    await appendAuditIn(db, {
      actor: ctx.principal ?? { label: "partners" },
      action: "partners.delegation.revoke",
      resourceType: "access_delegation",
      resourceId: delegationId,
      outcome: "success",
      metadata: { partnerOrgId: existing.partner_org_id },
    });
    return toDelegation(row);
  });
}

/** As a CUSTOMER: all delegations I have granted. */
export async function listDelegationsByCustomer(ctx: TenantContext): Promise<Delegation[]> {
  return withTenant(ctx, async (db) => {
    const rows = await db.query<Row>(
      `SELECT ${COLS} FROM access_delegations WHERE customer_org_id = $1 ORDER BY created_at DESC`, [ctx.orgId]);
    return rows.map(toDelegation);
  });
}

/** As a PARTNER: all delegations granted to me (read-only view of what I hold). */
export async function listDelegationsForPartner(ctx: TenantContext): Promise<Delegation[]> {
  return withTenant(ctx, async (db) => {
    const rows = await db.query<Row>(
      `SELECT ${COLS} FROM access_delegations WHERE partner_org_id = $1 ORDER BY created_at DESC`, [ctx.orgId]);
    return rows.map(toDelegation);
  });
}
