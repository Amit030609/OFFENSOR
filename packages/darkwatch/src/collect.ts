/**
 * Collection — queries each CONNECTED provider for each active monitor and
 * ingests normalised intelligence. Providers that are not connected are skipped
 * honestly (never fabricated). In this environment only the simulated demo
 * provider is connectable, so collection yields clearly-labelled demo records;
 * a real provider yields real intelligence once its adapter is implemented.
 */
import { type Principal, type TenantContext } from "@offensor/platform-core";
import { withTenant } from "@offensor/data";
import { appendAuditIn } from "@offensor/audit";
import { ingestIntel } from "./intel.js";
import { getProvider } from "./providers/registry.js";
import { ProviderNotConnectedError, type ProviderConnection } from "./providers/sdk.js";
import type { IntelCategory, MonitorKind, ProviderStatus } from "./types.js";

type Ctx = TenantContext & { principal?: Principal };

export interface CollectionSummary {
  monitorsQueried: number;
  providersQueried: string[];
  providersSkipped: { providerKey: string; reason: string }[];
  collected: number;
  simulated: boolean;
}

interface MonitorRow { id: string; kind: MonitorKind; value: string; categories: unknown; }
interface ProviderRow { provider_key: string; status: ProviderStatus; }

export async function runCollection(ctx: Ctx, monitorId?: string): Promise<CollectionSummary> {
  const monitors = await withTenant(ctx, async (db) =>
    db.query<MonitorRow>(
      `SELECT id, kind, value, categories FROM darkwatch_monitors
       WHERE status = 'active' ${monitorId ? "AND id = $1" : ""}`,
      monitorId ? [monitorId] : [],
    ),
  );
  const providerRows = await withTenant(ctx, async (db) =>
    db.query<ProviderRow>(`SELECT provider_key, status FROM darkwatch_providers`),
  );

  const summary: CollectionSummary = {
    monitorsQueried: monitors.length, providersQueried: [], providersSkipped: [], collected: 0, simulated: false,
  };
  const queried = new Set<string>();

  for (const m of monitors) {
    const cats = (Array.isArray(m.categories) ? m.categories : []) as IntelCategory[];
    for (const pr of providerRows) {
      const adapter = getProvider(pr.provider_key);
      if (!adapter) continue;
      const desc = adapter.descriptor();
      const supported = desc.categories.filter((c) => cats.includes(c));
      if (supported.length === 0) continue;

      // Only CONNECTED providers are queried. Anything else is skipped honestly.
      if (pr.status !== "connected") {
        if (!queried.has(pr.provider_key)) {
          summary.providersSkipped.push({ providerKey: pr.provider_key, reason: pr.status });
        }
        continue;
      }
      const conn: ProviderConnection = { providerKey: pr.provider_key, status: pr.status };
      try {
        const result = await adapter.search(conn, { monitorKind: m.kind, value: m.value, categories: supported });
        if (result.simulated) summary.simulated = true;
        for (const rec of result.records) {
          await ingestIntel(ctx, {
            monitorId: m.id,
            category: rec.category, recordType: rec.recordType, title: rec.title,
            ...(rec.summary ? { summary: rec.summary } : {}),
            providerKey: pr.provider_key, sourceRef: rec.sourceRef,
            severity: rec.severity, confidence: rec.confidence, verification: rec.verification,
            ...(rec.assetRef ? { assetRef: rec.assetRef } : {}),
            dataClassification: rec.dataClassification, indicators: rec.indicators,
            ...(rec.metadata ? { metadata: rec.metadata } : {}),
            simulated: result.simulated,
            ...(rec.firstSeenAt ? { firstSeenAt: rec.firstSeenAt } : {}),
            ...(rec.lastSeenAt ? { lastSeenAt: rec.lastSeenAt } : {}),
          });
          summary.collected += 1;
        }
        queried.add(pr.provider_key);
      } catch (e) {
        if (e instanceof ProviderNotConnectedError) {
          if (!queried.has(pr.provider_key)) summary.providersSkipped.push({ providerKey: pr.provider_key, reason: "not_connected" });
          continue;
        }
        throw e;
      }
    }
  }
  summary.providersQueried = [...queried];

  // Record the collection run and refresh last_collection_at for queried providers.
  await withTenant(ctx, async (db) => {
    for (const key of summary.providersQueried) {
      await db.query(`UPDATE darkwatch_providers SET last_collection_at = now(), updated_at = now() WHERE provider_key = $1`, [key]);
    }
    await appendAuditIn(db, {
      actor: ctx.principal ?? { label: "darkwatch" },
      action: "darkwatch.collection.run",
      resourceType: "darkwatch_collection",
      resourceId: monitorId ?? "all",
      outcome: "success",
      metadata: {
        monitors: summary.monitorsQueried, collected: summary.collected,
        providersQueried: summary.providersQueried, simulated: summary.simulated,
      },
    });
  });

  return summary;
}
