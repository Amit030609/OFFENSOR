/**
 * Peer benchmarking: where a tenant's posture sits relative to the anonymised,
 * aggregate posture of other tenants on the platform.
 *
 * Honesty constraints (non-negotiable):
 *   * The cohort is the set of OTHER tenants that have captured at least one
 *     snapshot — their latest score only. No tenant identity, name or
 *     per-tenant figure is ever returned.
 *   * Below a minimum cohort size the result is `insufficient_peers` with no
 *     percentile — we never manufacture a comparison from too few peers.
 *   * The percentile is computed from real stored snapshots, not a modelled or
 *     claimed "industry average". It is labelled as the Offensor platform
 *     cohort, not an external standard.
 *
 * The cross-tenant aggregate runs on the control-plane (owner) role, which is
 * the only legitimate way to compute a platform-wide statistic; it returns
 * aggregate numbers exclusively.
 */

import type { OrgId, TenantContext } from "@offensor/platform-core";
import { withAdmin } from "@offensor/data";

/** Minimum number of OTHER tenants required before a percentile is reported. */
export const MIN_COHORT = 5;

export interface Benchmark {
  status: "ok" | "insufficient_peers";
  /** This tenant's latest score, or null if it has no snapshot yet. */
  score: number | null;
  /** Number of OTHER tenants in the cohort. */
  cohortSize: number;
  /** Percentile 0..100 (share of peers this tenant scores at or above). */
  percentile?: number;
  /** Aggregate cohort statistics (peers only), when the cohort is large enough. */
  cohort?: { min: number; median: number; max: number };
  source: "offensor-platform-cohort";
  generatedAt: string;
}

function median(sorted: number[]): number {
  if (sorted.length === 0) return 0;
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? Math.round((sorted[mid - 1]! + sorted[mid]!) / 2) : sorted[mid]!;
}

/**
 * Benchmark the given tenant against all other tenants' latest snapshot scores.
 * `orgId` is used only to exclude the tenant from its own peer cohort.
 */
export async function computeBenchmark(ctx: TenantContext): Promise<Benchmark> {
  const orgId: OrgId = ctx.orgId;
  const { self, peers } = await withAdmin(async (db) => {
    // Latest score per org from the control-plane benchmark feed. The owner role
    // bypasses the (non-forced) RLS policy to read every org's row.
    const rows = await db.query<{ org_id: string; score: number }>(
      `SELECT org_id, score FROM benchmark_scores`,
    );
    let selfScore: number | null = null;
    const peerScores: number[] = [];
    for (const r of rows) {
      if (r.org_id === orgId) selfScore = r.score;
      else peerScores.push(r.score);
    }
    return { self: selfScore, peers: peerScores };
  });

  const generatedAt = new Date().toISOString();
  if (peers.length < MIN_COHORT || self === null) {
    return {
      status: "insufficient_peers",
      score: self,
      cohortSize: peers.length,
      source: "offensor-platform-cohort",
      generatedAt,
    };
  }

  const sorted = [...peers].sort((a, b) => a - b);
  const atOrBelow = sorted.filter((s) => s <= self).length;
  const percentile = Math.round((atOrBelow / sorted.length) * 100);
  return {
    status: "ok",
    score: self,
    cohortSize: peers.length,
    percentile,
    cohort: { min: sorted[0]!, median: median(sorted), max: sorted[sorted.length - 1]! },
    source: "offensor-platform-cohort",
    generatedAt,
  };
}
