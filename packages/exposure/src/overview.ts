/**
 * Exposure overview — a read-only aggregation for the executive/CTEM dashboard.
 * Honest by construction: it counts only what is actually stored, and reports
 * whether the data includes simulated (demonstration) records.
 */
import { type Principal, type TenantContext } from "@offensor/platform-core";
import { withTenant } from "@offensor/data";
import type { Severity, LifecycleState } from "./types.js";

type Ctx = TenantContext & { principal?: Principal };

export interface ExposureOverview {
  surface: { total: number; byKind: Record<string, number>; simulated: number };
  exposures: {
    total: number;
    open: number;            // not verified/accepted
    bySeverity: Record<Severity, number>;
    byLifecycle: Record<LifecycleState, number>;
    returned: number;        // currently in 'returned' state
    kev: number;             // flagged known-exploited
    simulated: number;
  };
  scopes: { total: number; verified: number };
  sources: { connected: number };
  hasData: boolean;
  containsSimulated: boolean;
}

const ZERO_SEV: Record<Severity, number> = { critical: 0, high: 0, medium: 0, low: 0, info: 0 };
const ZERO_LIFE: Record<LifecycleState, number> = {
  discovered: 0, prioritised: 0, validated: 0, mobilised: 0, verified: 0, accepted: 0, returned: 0,
};

export async function exposureOverview(ctx: Ctx): Promise<ExposureOverview> {
  return withTenant(ctx, async (db) => {
    const surfaceRows = await db.query<{ kind: string; n: string; sim: string }>(
      `SELECT kind, count(*)::text AS n, count(*) FILTER (WHERE simulated)::text AS sim FROM surface_assets GROUP BY kind`,
    );
    const byKind: Record<string, number> = {};
    let surfaceTotal = 0, surfaceSim = 0;
    for (const r of surfaceRows) { byKind[r.kind] = Number(r.n); surfaceTotal += Number(r.n); surfaceSim += Number(r.sim); }

    const sevRows = await db.query<{ severity: Severity; n: string }>(`SELECT severity, count(*)::text AS n FROM exposures GROUP BY severity`);
    const bySeverity = { ...ZERO_SEV };
    for (const r of sevRows) bySeverity[r.severity] = Number(r.n);

    const lifeRows = await db.query<{ lifecycle_state: LifecycleState; n: string }>(`SELECT lifecycle_state, count(*)::text AS n FROM exposures GROUP BY lifecycle_state`);
    const byLifecycle = { ...ZERO_LIFE };
    for (const r of lifeRows) byLifecycle[r.lifecycle_state] = Number(r.n);

    const agg = await db.maybeOne<{ total: string; kev: string; sim: string; returned: string; open: string }>(
      `SELECT count(*)::text AS total,
              count(*) FILTER (WHERE kev)::text AS kev,
              count(*) FILTER (WHERE simulated)::text AS sim,
              count(*) FILTER (WHERE lifecycle_state = 'returned')::text AS returned,
              count(*) FILTER (WHERE lifecycle_state NOT IN ('verified','accepted'))::text AS open
       FROM exposures`,
    );
    const scopeAgg = await db.maybeOne<{ total: string; verified: string }>(
      `SELECT count(*)::text AS total, count(*) FILTER (WHERE verification_status = 'verified')::text AS verified FROM exposure_scopes`,
    );
    const srcAgg = await db.maybeOne<{ connected: string }>(
      `SELECT count(*) FILTER (WHERE status = 'connected')::text AS connected FROM exposure_sources`,
    );

    const total = Number(agg?.total ?? 0);
    return {
      surface: { total: surfaceTotal, byKind, simulated: surfaceSim },
      exposures: {
        total, open: Number(agg?.open ?? 0), bySeverity, byLifecycle,
        returned: Number(agg?.returned ?? 0), kev: Number(agg?.kev ?? 0), simulated: Number(agg?.sim ?? 0),
      },
      scopes: { total: Number(scopeAgg?.total ?? 0), verified: Number(scopeAgg?.verified ?? 0) },
      sources: { connected: Number(srcAgg?.connected ?? 0) },
      hasData: surfaceTotal > 0 || total > 0,
      containsSimulated: surfaceSim > 0 || Number(agg?.sim ?? 0) > 0,
    };
  });
}
