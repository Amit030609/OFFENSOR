/**
 * Customer-facing access history — the immutable record of partner activity in
 * the customer's own tenant (portfolio views, delegated data access, denied
 * attempts, link and delegation changes). Read from the append-only audit_log
 * in the customer's RLS context, so a customer sees only its own history.
 */
import { type TenantContext } from "@offensor/platform-core";
import { withTenant } from "@offensor/data";

export interface AccessHistoryEntry {
  id: string;
  actorLabel: string;
  action: string;
  resourceType: string | null;
  resourceId: string | null;
  outcome: string;
  metadata: Record<string, unknown>;
  at: string;
}

interface Row {
  id: string; actor_label: string; action: string; resource_type: string | null;
  resource_id: string | null; outcome: string; metadata: unknown; at: string;
}

export async function customerAccessHistory(ctx: TenantContext, limit = 100): Promise<AccessHistoryEntry[]> {
  const n = Math.min(Math.max(1, limit), 500);
  return withTenant(ctx, async (db) => {
    const rows = await db.query<Row>(
      `SELECT id, actor_label, action, resource_type, resource_id, outcome, metadata, at
         FROM audit_log
        WHERE org_id = $1 AND action LIKE 'partners.%'
        ORDER BY at DESC
        LIMIT ${n}`,
      [ctx.orgId],
    );
    return rows.map((r) => ({
      id: r.id, actorLabel: r.actor_label, action: r.action,
      resourceType: r.resource_type, resourceId: r.resource_id, outcome: r.outcome,
      metadata: (r.metadata && typeof r.metadata === "object" ? r.metadata : {}) as Record<string, unknown>,
      at: r.at,
    }));
  });
}
