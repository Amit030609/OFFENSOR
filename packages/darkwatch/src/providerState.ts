/**
 * Per-tenant provider connection state, merged with the provider catalogue.
 *
 * Connecting a REAL provider does not make it operational: without licensed
 * credentials and a commercial agreement it is recorded as `awaiting_credentials`
 * and still refuses collection. Only the simulated demo provider becomes
 * `connected` here (producing clearly-labelled demonstration data). This is the
 * honest production boundary the directive requires.
 */
import { type Principal, type TenantContext, ValidationError } from "@offensor/platform-core";
import { withTenant } from "@offensor/data";
import { appendAuditIn } from "@offensor/audit";
import { ProviderStateId } from "./ids.js";
import type { ProviderStatus, IntelCategory } from "./types.js";
import type { DataProvenance } from "./providers/sdk.js";
import { listCatalogue, getProvider, getDescriptor, SIMULATED_PROVIDER_KEY } from "./providers/registry.js";

type Ctx = TenantContext & { principal?: Principal };

export interface ProviderView {
  providerKey: string;
  name: string;
  summary: string;
  categories: IntelCategory[];
  provenance: DataProvenance;
  requiresCredentials: boolean;
  coverageNote: string;
  status: ProviderStatus;
  lastCollectionAt?: string;
  note?: string;
  health?: { status: string; note: string };
}

interface StateRow {
  provider_key: string; status: ProviderStatus; last_collection_at: string | null; note: string | null;
}

/** The catalogue, each entry annotated with this tenant's connection state. */
export async function listProviders(ctx: TenantContext): Promise<ProviderView[]> {
  return withTenant(ctx, async (db) => {
    const rows = await db.query<StateRow>(
      `SELECT provider_key, status, last_collection_at, note FROM darkwatch_providers`,
    );
    const state = new Map(rows.map((r) => [r.provider_key, r]));
    return listCatalogue().map((d) => {
      const s = state.get(d.key);
      const status: ProviderStatus = s?.status ?? "not_connected";
      return {
        providerKey: d.key, name: d.name, summary: d.summary, categories: d.categories,
        provenance: d.provenance, requiresCredentials: d.requiresCredentials, coverageNote: d.coverageNote,
        status,
        ...(s?.last_collection_at ? { lastCollectionAt: s.last_collection_at } : {}),
        ...(s?.note ? { note: s.note } : {}),
      };
    });
  });
}

/**
 * Record a tenant's intent to use a provider. The simulated demo provider is
 * connected; a real provider is recorded as `awaiting_credentials` — never
 * `connected` — until a real integration with licensed credentials exists.
 */
export async function connectProvider(ctx: Ctx, providerKey: string): Promise<ProviderView> {
  const descriptor = getDescriptor(providerKey);
  if (!descriptor) throw new ValidationError(`unknown provider: ${providerKey}`, { safeMessage: "unknown provider" });

  const status: ProviderStatus = providerKey === SIMULATED_PROVIDER_KEY ? "connected" : "awaiting_credentials";
  const note = providerKey === SIMULATED_PROVIDER_KEY
    ? "Simulated demo provider connected — produces labelled demonstration intelligence."
    : "Connection requested. Operational only once licensed credentials and a commercial agreement are in place.";

  return withTenant(ctx, async (db) => {
    await db.one<{ id: string }>(
      `INSERT INTO darkwatch_providers (id, org_id, provider_key, status, note)
       VALUES ($1,$2,$3,$4,$5)
       ON CONFLICT (org_id, provider_key)
       DO UPDATE SET status = EXCLUDED.status, note = EXCLUDED.note, updated_at = now()
       RETURNING id`,
      [ProviderStateId.generate(), ctx.orgId, providerKey, status, note],
    );
    await appendAuditIn(db, {
      actor: ctx.principal ?? { label: "darkwatch" },
      action: "darkwatch.provider.connect",
      resourceType: "darkwatch_provider", resourceId: providerKey, outcome: "success",
      metadata: { status },
    });
    return {
      providerKey, name: descriptor.name, summary: descriptor.summary, categories: descriptor.categories,
      provenance: descriptor.provenance, requiresCredentials: descriptor.requiresCredentials,
      coverageNote: descriptor.coverageNote, status, note,
    };
  });
}

export async function disconnectProvider(ctx: Ctx, providerKey: string): Promise<void> {
  if (!getDescriptor(providerKey)) throw new ValidationError("unknown provider", { safeMessage: "unknown provider" });
  return withTenant(ctx, async (db) => {
    await db.query(
      `UPDATE darkwatch_providers SET status = 'disabled', updated_at = now() WHERE provider_key = $1`,
      [providerKey],
    );
    await appendAuditIn(db, {
      actor: ctx.principal ?? { label: "darkwatch" },
      action: "darkwatch.provider.disconnect",
      resourceType: "darkwatch_provider", resourceId: providerKey, outcome: "success", metadata: {},
    });
  });
}

/** Live health of a provider adapter given this tenant's connection state. */
export async function providerHealth(ctx: TenantContext, providerKey: string): Promise<{ status: string; note: string }> {
  const adapter = getProvider(providerKey);
  if (!adapter) throw new ValidationError("unknown provider", { safeMessage: "unknown provider" });
  const row = await withTenant(ctx, async (db) =>
    db.maybeOne<StateRow>(`SELECT provider_key, status, last_collection_at, note FROM darkwatch_providers WHERE provider_key = $1`, [providerKey]),
  );
  const status = (row?.status ?? "not_connected") as ProviderStatus;
  return adapter.health({ providerKey, status });
}
