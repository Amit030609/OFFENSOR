/**
 * Integrations overview — the marketplace read model.
 *
 * Composes the connector catalogue (grouped by category, each annotated with
 * this tenant's connection state), honest totals, the ingested-findings summary
 * and the most recent jobs. A pure read over the tenant's own data: it invents
 * nothing and simply reflects what has actually been connected and run.
 */
import type { TenantContext } from "@offensor/platform-core";
import {
  CATEGORY_LABELS, CONNECTOR_CATEGORIES,
  type IntegrationsOverview, type MarketplaceGroup,
} from "./types.js";
import { listConnections } from "./connections.js";
import { listJobs, listFindings } from "./orchestrator.js";

export async function integrationsOverview(ctx: TenantContext): Promise<IntegrationsOverview> {
  const [connections, recentJobs, findings] = await Promise.all([
    listConnections(ctx),
    listJobs(ctx, { limit: 10 }),
    listFindings(ctx, { limit: 500 }),
  ]);

  const groups: MarketplaceGroup[] = CONNECTOR_CATEGORIES
    .map((category) => ({
      category,
      label: CATEGORY_LABELS[category],
      connectors: connections.filter((c) => c.category === category),
    }))
    .filter((g) => g.connectors.length > 0);

  const totals = {
    connectors: connections.length,
    connected: connections.filter((c) => c.status === "connected").length,
    awaitingCredentials: connections.filter((c) => c.status === "awaiting_credentials").length,
    operational: connections.filter((c) => c.operational).length,
  };

  return {
    groups,
    totals,
    findings: {
      total: findings.total,
      bySeverity: findings.bySeverity,
      simulatedOnly: findings.simulatedOnly,
    },
    recentJobs,
    generatedAt: new Date().toISOString(),
  };
}
