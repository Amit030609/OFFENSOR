/**
 * Evidence freshness / validity indicators.
 *
 * Security evidence decays: a finding proven (or cleared) six months ago says
 * little about today. Freshness is a transparent function of how long ago the
 * current evidence version was produced, with documented thresholds. It is an
 * indicator to prompt re-testing, never a claim that stale evidence is false.
 */

export type Freshness = "fresh" | "aging" | "stale";

/**
 * Documented thresholds (days). Evidence is:
 *   - fresh  : age <= FRESH_MAX_DAYS
 *   - aging  : FRESH_MAX_DAYS < age <= AGING_MAX_DAYS
 *   - stale  : age > AGING_MAX_DAYS
 */
export const FRESH_MAX_DAYS = 30;
export const AGING_MAX_DAYS = 90;

const MS_PER_DAY = 86_400_000;

export interface FreshnessResult {
  freshness: Freshness;
  ageDays: number;
  /** The reference timestamp the age was measured from. */
  asOf: string;
}

/** Freshness of a single reference timestamp (ISO) relative to `now`. */
export function freshnessFor(referenceIso: string, now: Date = new Date()): FreshnessResult {
  const ref = new Date(referenceIso).getTime();
  const ageDays = Math.max(0, Math.floor((now.getTime() - ref) / MS_PER_DAY));
  const freshness: Freshness =
    ageDays <= FRESH_MAX_DAYS ? "fresh" : ageDays <= AGING_MAX_DAYS ? "aging" : "stale";
  return { freshness, ageDays, asOf: referenceIso };
}

export interface FreshnessSummary {
  fresh: number;
  aging: number;
  stale: number;
  total: number;
  /** Fraction (0–1) of evidence that is still fresh. */
  freshFraction: number;
}

/** Summarise freshness across a set of reference timestamps. */
export function freshnessSummary(
  referenceIsos: readonly string[],
  now: Date = new Date(),
): FreshnessSummary {
  const summary: FreshnessSummary = { fresh: 0, aging: 0, stale: 0, total: 0, freshFraction: 0 };
  for (const iso of referenceIsos) {
    summary[freshnessFor(iso, now).freshness] += 1;
    summary.total += 1;
  }
  summary.freshFraction = summary.total === 0 ? 0 : summary.fresh / summary.total;
  return summary;
}
