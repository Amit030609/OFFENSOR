/**
 * Partner links — the explicit, consent-based relationship between a partner
 * org and a customer org. A partner REQUESTS a link (pending); the customer
 * APPROVES (active, choosing which portfolio categories to share) or REJECTS,
 * and may REVOKE at any time. No access of any kind exists until the link is
 * active, and portfolio access is confined to the consented categories.
 *
 * Both tables are RLS-isolated to the two orgs involved, so a partner can never
 * see or act on another partner's links. The state machine (who may make which
 * transition) is enforced here and audited.
 */
import { type Principal, type TenantContext, type OrgId } from "@offensor/platform-core";
import { withTenant } from "@offensor/data";
import { appendAuditIn } from "@offensor/audit";
import { ValidationError, NotFoundError, PermissionDeniedError } from "@offensor/platform-core";
import { PartnerLinkId } from "./ids.js";

export type LinkStatus = "pending" | "active" | "revoked" | "rejected";
export type PortfolioScope = "identity" | "products" | "status" | "deployment" | "posture" | "commercial";
export const PORTFOLIO_SCOPES: PortfolioScope[] = ["identity", "products", "status", "deployment", "posture", "commercial"];
const DEFAULT_SCOPES: PortfolioScope[] = ["identity", "products", "status"];

export interface PartnerLink {
  id: string;
  partnerOrgId: string;
  customerOrgId: string;
  status: LinkStatus;
  portfolioScopes: PortfolioScope[];
  requestedBy?: string;
  decidedBy?: string;
  decidedAt?: string;
  createdAt: string;
  updatedAt: string;
}

interface Row {
  id: string; partner_org_id: string; customer_org_id: string; status: LinkStatus;
  portfolio_scopes: unknown; requested_by: string | null; decided_by: string | null;
  decided_at: string | null; created_at: string; updated_at: string;
}
const COLS = `id, partner_org_id, customer_org_id, status, portfolio_scopes,
  requested_by, decided_by, decided_at, created_at, updated_at`;

function scopes(v: unknown): PortfolioScope[] {
  if (!Array.isArray(v)) return [];
  return v.filter((s): s is PortfolioScope => typeof s === "string" && (PORTFOLIO_SCOPES as string[]).includes(s));
}
function toLink(r: Row): PartnerLink {
  return {
    id: r.id, partnerOrgId: r.partner_org_id, customerOrgId: r.customer_org_id, status: r.status,
    portfolioScopes: scopes(r.portfolio_scopes),
    ...(r.requested_by ? { requestedBy: r.requested_by } : {}),
    ...(r.decided_by ? { decidedBy: r.decided_by } : {}),
    ...(r.decided_at ? { decidedAt: r.decided_at } : {}),
    createdAt: r.created_at, updatedAt: r.updated_at,
  };
}

type Ctx = TenantContext & { principal?: Principal };
const actorId = (ctx: Ctx) => (ctx.principal ? String(ctx.principal.id) : null);

/**
 * Partner requests a link to a customer, identified by org id. Creates a
 * pending link owned (on the partner side) by this org. Idempotent-ish: a
 * second request while one is pending/active is rejected.
 */
export async function requestPartnerLink(ctx: Ctx, customerOrgId: string): Promise<PartnerLink> {
  if (!customerOrgId || customerOrgId === ctx.orgId) {
    throw new ValidationError("a distinct customer org id is required", { safeMessage: "a valid customer organisation is required" });
  }
  return withTenant(ctx, async (db) => {
    const existing = await db.maybeOne<Row>(
      `SELECT ${COLS} FROM partner_links WHERE partner_org_id = $1 AND customer_org_id = $2`,
      [ctx.orgId, customerOrgId],
    );
    if (existing && (existing.status === "pending" || existing.status === "active")) {
      throw new ValidationError("a link already exists for this customer", { safeMessage: "a link already exists for this customer" });
    }
    const id = PartnerLinkId.generate();
    // Re-request after a prior rejection/revocation: reset to pending.
    const row = existing
      ? await db.one<Row>(
          `UPDATE partner_links SET status = 'pending', requested_by = $2, decided_by = NULL,
             decided_at = NULL, updated_at = now() WHERE id = $1 RETURNING ${COLS}`,
          [existing.id, actorId(ctx)],
        )
      : await db.one<Row>(
          `INSERT INTO partner_links (id, partner_org_id, customer_org_id, status, requested_by)
           VALUES ($1,$2,$3,'pending',$4) RETURNING ${COLS}`,
          [id, ctx.orgId, customerOrgId, actorId(ctx)],
        );
    await appendAuditIn(db, {
      actor: ctx.principal ?? { label: "partners" },
      action: "partners.link.request",
      resourceType: "partner_link",
      resourceId: row.id,
      outcome: "success",
      metadata: { partnerOrgId: ctx.orgId, customerOrgId },
    });
    return toLink(row);
  });
}

/** Customer approves a pending link, choosing which portfolio categories to share. */
export async function approvePartnerLink(ctx: Ctx, linkId: string, portfolioScopes?: PortfolioScope[]): Promise<PartnerLink> {
  return withTenant(ctx, async (db) => {
    const link = await db.maybeOne<Row>(`SELECT ${COLS} FROM partner_links WHERE id = $1 FOR UPDATE`, [linkId]);
    if (!link) throw new NotFoundError("partner link not found");
    // Only the CUSTOMER side may approve.
    if (link.customer_org_id !== ctx.orgId) {
      throw new PermissionDeniedError("only the customer organisation can approve this link");
    }
    if (link.status !== "pending") {
      throw new ValidationError("only a pending link can be approved", { safeMessage: "only a pending link can be approved" });
    }
    const chosen = (portfolioScopes && portfolioScopes.length ? portfolioScopes : DEFAULT_SCOPES)
      .filter((s) => PORTFOLIO_SCOPES.includes(s));
    const row = await db.one<Row>(
      `UPDATE partner_links SET status = 'active', portfolio_scopes = $2::jsonb,
         decided_by = $3, decided_at = now(), updated_at = now() WHERE id = $1 RETURNING ${COLS}`,
      [linkId, JSON.stringify(chosen.length ? chosen : DEFAULT_SCOPES), actorId(ctx)],
    );
    await appendAuditIn(db, {
      actor: ctx.principal ?? { label: "partners" },
      action: "partners.link.approve",
      resourceType: "partner_link",
      resourceId: linkId,
      outcome: "success",
      metadata: { partnerOrgId: link.partner_org_id, portfolioScopes: chosen },
    });
    return toLink(row);
  });
}

/** Customer updates the consented portfolio categories on an active link. */
export async function updatePortfolioScopes(ctx: Ctx, linkId: string, portfolioScopes: PortfolioScope[]): Promise<PartnerLink> {
  return withTenant(ctx, async (db) => {
    const link = await db.maybeOne<Row>(`SELECT ${COLS} FROM partner_links WHERE id = $1 FOR UPDATE`, [linkId]);
    if (!link) throw new NotFoundError("partner link not found");
    if (link.customer_org_id !== ctx.orgId) {
      throw new PermissionDeniedError("only the customer organisation can change portfolio sharing");
    }
    const chosen = portfolioScopes.filter((s) => PORTFOLIO_SCOPES.includes(s));
    const row = await db.one<Row>(
      `UPDATE partner_links SET portfolio_scopes = $2::jsonb, updated_at = now() WHERE id = $1 RETURNING ${COLS}`,
      [linkId, JSON.stringify(chosen)],
    );
    await appendAuditIn(db, {
      actor: ctx.principal ?? { label: "partners" },
      action: "partners.link.scopes",
      resourceType: "partner_link",
      resourceId: linkId,
      outcome: "success",
      metadata: { portfolioScopes: chosen },
    });
    return toLink(row);
  });
}

/** Customer rejects a pending link, or revokes an active one. Either side effect ends access. */
export async function revokePartnerLink(ctx: Ctx, linkId: string): Promise<PartnerLink> {
  return withTenant(ctx, async (db) => {
    const link = await db.maybeOne<Row>(`SELECT ${COLS} FROM partner_links WHERE id = $1 FOR UPDATE`, [linkId]);
    if (!link) throw new NotFoundError("partner link not found");
    // The customer can revoke/reject. A partner may also withdraw its own request/link.
    const isCustomer = link.customer_org_id === ctx.orgId;
    const isPartner = link.partner_org_id === ctx.orgId;
    if (!isCustomer && !isPartner) {
      throw new PermissionDeniedError("not a party to this link");
    }
    const next: LinkStatus = link.status === "pending" && isCustomer ? "rejected" : "revoked";
    const row = await db.one<Row>(
      `UPDATE partner_links SET status = $2, decided_by = $3, decided_at = now(), updated_at = now()
       WHERE id = $1 RETURNING ${COLS}`,
      [linkId, next, actorId(ctx)],
    );
    await appendAuditIn(db, {
      actor: ctx.principal ?? { label: "partners" },
      action: next === "rejected" ? "partners.link.reject" : "partners.link.revoke",
      resourceType: "partner_link",
      resourceId: linkId,
      outcome: "success",
      metadata: { by: isCustomer ? "customer" : "partner" },
    });
    return toLink(row);
  });
}

/** As a PARTNER: the customers linked to me (any status; filter in caller). */
export async function listPartnerCustomers(ctx: TenantContext): Promise<PartnerLink[]> {
  return withTenant(ctx, async (db) => {
    const rows = await db.query<Row>(
      `SELECT ${COLS} FROM partner_links WHERE partner_org_id = $1 ORDER BY created_at DESC`, [ctx.orgId]);
    return rows.map(toLink);
  });
}

/** As a CUSTOMER: the partners linked to me (any status). */
export async function listCustomerPartners(ctx: TenantContext): Promise<PartnerLink[]> {
  return withTenant(ctx, async (db) => {
    const rows = await db.query<Row>(
      `SELECT ${COLS} FROM partner_links WHERE customer_org_id = $1 ORDER BY created_at DESC`, [ctx.orgId]);
    return rows.map(toLink);
  });
}

/** Internal: the active link between a partner and a customer, or null. */
export async function activeLink(partnerOrgId: OrgId, customerOrgId: string): Promise<PartnerLink | null> {
  return withTenant({ orgId: partnerOrgId }, async (db) => {
    const row = await db.maybeOne<Row>(
      `SELECT ${COLS} FROM partner_links
       WHERE partner_org_id = $1 AND customer_org_id = $2 AND status = 'active'`,
      [partnerOrgId, customerOrgId],
    );
    return row ? toLink(row) : null;
  });
}
