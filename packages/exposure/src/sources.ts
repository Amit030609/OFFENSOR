/**
 * Discovery sources — per-tenant connection state for an external-surface
 * discovery source. Like the DarkWatch provider model, a source is NOT
 * connected until real credentials + authorisation exist. The only source that
 * can be `connected` without credentials is the built-in `simulated_demo`,
 * whose output is explicitly flagged simulated.
 */
import { type Principal, type TenantContext, ValidationError, NotFoundError } from "@offensor/platform-core";
import { withTenant } from "@offensor/data";
import { appendAuditIn } from "@offensor/audit";
import { SourceId } from "./ids.js";
import { type DiscoverySource, type SourceStatus, type SourceDescriptor } from "./types.js";

type Ctx = TenantContext & { principal?: Principal };
const actor = (ctx: Ctx): Principal => ctx.principal ?? { kind: "service", id: "exposure", label: "exposure-engine" };

export const SIMULATED_SOURCE_KEY = "simulated_demo";

/**
 * The source catalogue. `simulated_demo` is the only source this codebase can
 * run; the real sources are descriptors only — connecting them requires
 * licensed credentials and are handled through the integration framework. They
 * are listed so the surface is honest about what exists versus what is wired.
 */
export const SOURCE_CATALOGUE: SourceDescriptor[] = [
  {
    key: SIMULATED_SOURCE_KEY,
    name: "Simulated discovery (demo)",
    summary: "Generates clearly-flagged demonstration surface assets and exposures for a verified scope. No real network activity.",
    simulated: true,
    produces: ["domain", "subdomain", "ip", "host", "service", "certificate", "web_endpoint"],
  },
  { key: "censys", name: "Censys", summary: "Internet-wide host, service and certificate intelligence. Requires a licensed API credential.", simulated: false, produces: ["host", "ip", "service", "certificate", "web_endpoint"] },
  { key: "shodan", name: "Shodan", summary: "Internet-facing service and banner intelligence. Requires a licensed API credential.", simulated: false, produces: ["host", "ip", "service"] },
  { key: "crtsh", name: "Certificate Transparency", summary: "Subdomain discovery via certificate-transparency logs. Requires an authorised connector.", simulated: false, produces: ["subdomain", "certificate"] },
  { key: "cloud_inventory", name: "Cloud inventory", summary: "Cloud-provider asset inventory (AWS/Azure/GCP). Requires a connected cloud integration.", simulated: false, produces: ["cloud_resource", "ip", "host"] },
];

export function getDescriptor(key: string): SourceDescriptor | undefined {
  return SOURCE_CATALOGUE.find((s) => s.key === key);
}

interface Row {
  id: string; source_key: string; status: SourceStatus; last_run_at: string | null;
  last_error: string | null; config: unknown; created_at: string; updated_at: string;
}
const COLS = `id, source_key, status, last_run_at, last_error, config, created_at, updated_at`;

function toSource(r: Row): DiscoverySource {
  return {
    id: r.id, sourceKey: r.source_key, status: r.status,
    ...(r.last_run_at ? { lastRunAt: r.last_run_at } : {}),
    ...(r.last_error ? { lastError: r.last_error } : {}),
    config: (r.config && typeof r.config === "object" ? r.config : {}) as Record<string, unknown>,
    createdAt: r.created_at, updatedAt: r.updated_at,
  };
}

/** Ensure a per-tenant source row exists (idempotent), returning its current state. */
export async function ensureSource(ctx: Ctx, sourceKey: string): Promise<DiscoverySource> {
  if (!getDescriptor(sourceKey)) throw new ValidationError("unknown source", { safeMessage: "unknown discovery source" });
  return withTenant(ctx, async (db) => {
    const existing = await db.maybeOne<Row>(`SELECT ${COLS} FROM exposure_sources WHERE source_key = $1`, [sourceKey]);
    if (existing) return toSource(existing);
    const row = await db.one<Row>(
      `INSERT INTO exposure_sources (id, org_id, source_key, status) VALUES ($1,$2,$3,$4) RETURNING ${COLS}`,
      [SourceId.generate(), ctx.orgId, sourceKey, "not_connected"],
    );
    return toSource(row);
  });
}

export async function listSources(ctx: Ctx): Promise<DiscoverySource[]> {
  return withTenant(ctx, async (db) => {
    const rows = await db.query<Row>(`SELECT ${COLS} FROM exposure_sources ORDER BY source_key`);
    const byKey = new Map(rows.map((r) => [r.source_key, toSource(r)]));
    // Surface the full catalogue, with any persisted state overlaid.
    return SOURCE_CATALOGUE.map((d) =>
      byKey.get(d.key) ?? {
        id: "", sourceKey: d.key, status: "not_connected" as SourceStatus, config: {},
        createdAt: "", updatedAt: "",
      },
    );
  });
}

/**
 * Connect a source. The simulated source connects immediately. Any real source
 * is set to `awaiting_credentials` — it never becomes `connected` here, because
 * this codebase holds no provider credentials and performs no real discovery.
 */
export async function connectSource(ctx: Ctx, sourceKey: string): Promise<DiscoverySource> {
  const desc = getDescriptor(sourceKey);
  if (!desc) throw new ValidationError("unknown source", { safeMessage: "unknown discovery source" });
  await ensureSource(ctx, sourceKey);
  const target: SourceStatus = desc.simulated ? "connected" : "awaiting_credentials";
  return withTenant(ctx, async (db) => {
    const row = await db.one<Row>(
      `UPDATE exposure_sources SET status = $2, updated_at = now() WHERE source_key = $1 RETURNING ${COLS}`,
      [sourceKey, target],
    );
    await appendAuditIn(db, {
      actor: actor(ctx), action: "exposure.source.connect", resourceType: "exposure_source", resourceId: row.id,
      outcome: "success", metadata: { sourceKey, status: target },
    });
    return toSource(row);
  });
}

export async function disconnectSource(ctx: Ctx, sourceKey: string): Promise<DiscoverySource> {
  return withTenant(ctx, async (db) => {
    const existing = await db.maybeOne<Row>(`SELECT id FROM exposure_sources WHERE source_key = $1`, [sourceKey]);
    if (!existing) throw new NotFoundError("source not found");
    const row = await db.one<Row>(
      `UPDATE exposure_sources SET status = 'not_connected', updated_at = now() WHERE source_key = $1 RETURNING ${COLS}`,
      [sourceKey],
    );
    await appendAuditIn(db, {
      actor: actor(ctx), action: "exposure.source.disconnect", resourceType: "exposure_source", resourceId: row.id,
      outcome: "success", metadata: { sourceKey },
    });
    return toSource(row);
  });
}

/** Mark a run timestamp (and optional error) against a source. */
export async function markSourceRun(ctx: Ctx, sourceKey: string, error?: string): Promise<void> {
  await withTenant(ctx, async (db) => {
    await db.query(
      `UPDATE exposure_sources SET last_run_at = now(), last_error = $2, updated_at = now() WHERE source_key = $1`,
      [sourceKey, error ?? null],
    );
  });
}
