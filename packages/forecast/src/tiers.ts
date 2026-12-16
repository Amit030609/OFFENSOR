/**
 * Readiness tiers: a transparent classification of a tenant's security posture
 * from its score, trend and evidence coverage. The criteria are fixed and
 * documented so a tier is always reproducible and explainable — it is a
 * description of current state, not a prediction.
 */

import type { TrendDirection } from "@offensor/arena";

export type Tier = "resilient" | "managed" | "developing" | "exposed";

export interface TierCriteria {
  tier: Tier;
  label: string;
  description: string;
}

export const TIERS: Record<Tier, TierCriteria> = {
  resilient: {
    tier: "resilient",
    label: "Resilient",
    description: "Strong score, well-evidenced, and not declining.",
  },
  managed: {
    tier: "managed",
    label: "Managed",
    description: "Fair-to-good score with reasonable evidence coverage.",
  },
  developing: {
    tier: "developing",
    label: "Developing",
    description: "Weak score or thin evidence; posture is being built.",
  },
  exposed: {
    tier: "exposed",
    label: "Exposed",
    description: "Low score with open, proven exposure needing urgent attention.",
  },
};

export interface TierInput {
  score: number;
  trend: TrendDirection;
  evidenceCoverage: number;
  openProven: number;
}

/**
 * Classify readiness. Deterministic, order-sensitive rules (first match wins):
 *   - exposed: low score AND open proven exposure
 *   - resilient: high score, good coverage, not declining
 *   - developing: weak score or thin coverage
 *   - managed: everything else
 */
export function classifyTier(input: TierInput): Tier {
  const { score, trend, evidenceCoverage, openProven } = input;
  if (score < 400 && openProven > 0) return "exposed";
  if (score >= 800 && evidenceCoverage >= 0.6 && trend !== "declining") return "resilient";
  if (score < 500 || evidenceCoverage < 0.3) return "developing";
  return "managed";
}
