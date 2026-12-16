/**
 * Posture projection engine.
 *
 * Projections are EXPLICITLY PROBABILISTIC and scenario-based. Each carries its
 * assumption, a confidence derived from how much history supports it, and a
 * disclaimer. Nothing here is presented as an established fact about the future
 * — that constraint is structural, not stylistic (every projection object
 * includes `kind: "projection"` and a `disclaimer`).
 */

export type Confidence = "low" | "medium" | "high";

export interface HistoryPoint {
  score: number;
  /** ISO timestamp. */
  at: string;
}

export interface ScenarioProjection {
  kind: "projection";
  scenario: string;
  assumption: string;
  projectedScore: number;
  horizonDays: number;
  confidence: Confidence;
  disclaimer: string;
}

const DISCLAIMER =
  "Projection derived from observed posture history under a stated assumption. " +
  "It is a scenario estimate, not a guarantee or prediction of fact.";

function clampScore(n: number): number {
  return Math.max(0, Math.min(1000, Math.round(n)));
}

/** Confidence from the number of supporting samples (more history ⇒ firmer). */
export function confidenceFromSamples(samples: number): Confidence {
  if (samples >= 6) return "high";
  if (samples >= 3) return "medium";
  return "low";
}

/** Least-squares slope (score units per day) over chronological history. */
export function dailySlope(history: HistoryPoint[]): number | null {
  const pts = [...history]
    .map((h) => ({ t: new Date(h.at).getTime(), score: h.score }))
    .sort((a, b) => a.t - b.t);
  if (pts.length < 2) return null;
  const t0 = pts[0]!.t;
  const xs = pts.map((p) => (p.t - t0) / 86_400_000); // days from first sample
  const ys = pts.map((p) => p.score);
  const n = xs.length;
  const sx = xs.reduce((a, b) => a + b, 0);
  const sy = ys.reduce((a, b) => a + b, 0);
  const sxx = xs.reduce((a, b) => a + b * b, 0);
  const sxy = xs.reduce((a, b, i) => a + b * ys[i]!, 0);
  const denom = n * sxx - sx * sx;
  if (denom === 0) return null; // all samples at the same instant
  return (n * sxy - sx * sy) / denom;
}

/**
 * Build scenario projections for a horizon. Always returns the "hold" scenario;
 * adds a "trend" scenario when there is enough dated history to fit a slope.
 */
export function projectScores(history: HistoryPoint[], horizonDays: number): ScenarioProjection[] {
  const chronological = [...history].sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime());
  const latest = chronological[chronological.length - 1]?.score ?? 0;
  const confidence = confidenceFromSamples(chronological.length);

  const scenarios: ScenarioProjection[] = [
    {
      kind: "projection",
      scenario: "hold",
      assumption: "Posture stays as it is today (no new findings, no remediation).",
      projectedScore: clampScore(latest),
      horizonDays,
      confidence,
      disclaimer: DISCLAIMER,
    },
  ];

  const slope = dailySlope(chronological);
  if (slope !== null) {
    scenarios.push({
      kind: "projection",
      scenario: "trend",
      assumption: "The recent rate of change in posture continues at the same pace.",
      projectedScore: clampScore(latest + slope * horizonDays),
      horizonDays,
      confidence,
      disclaimer: DISCLAIMER,
    });
  }

  return scenarios;
}
