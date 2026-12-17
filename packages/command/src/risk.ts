/**
 * Risk prioritisation — ranks consolidated findings with a transparent,
 * data-backed score. There is no hidden model and no fabricated weighting: the
 * score is a product of four explainable factors, and each finding carries the
 * factor values that produced it, so a customer can see exactly why something
 * ranks where it does.
 *
 *   priorityScore = severityWeight x proven x recency x product
 *
 *   severityWeight  critical 100 · high 70 · medium 40 · low 15 · info 5
 *   proven          1.5 when the finding is proven/confirmed, else 1.0
 *   recency         <=7d 1.0 · <=30d 0.85 · <=90d 0.7 · older 0.5
 *   product         1.0 for real records · 0.5 for demonstration/simulated
 *
 * Only actionable (open / in_progress) findings are ranked; resolved and
 * accepted findings are excluded.
 */

import { type TenantContext } from "@offensor/platform-core";
import { consolidatedFindings } from "./findings.js";
import type { PrioritisedFinding, RiskPrioritisation, Severity } from "./types.js";

const SEVERITY_WEIGHT: Record<Severity, number> = {
  critical: 100, high: 70, medium: 40, low: 15, info: 5,
};

function recencyFactor(detectedAt: string, now: number): number {
  const ageDays = (now - new Date(detectedAt).getTime()) / 86_400_000;
  if (ageDays <= 7) return 1.0;
  if (ageDays <= 30) return 0.85;
  if (ageDays <= 90) return 0.7;
  return 0.5;
}

export async function riskPrioritisation(
  ctx: TenantContext,
  limit = 50,
): Promise<RiskPrioritisation> {
  const consolidated = await consolidatedFindings(ctx, {});
  const now = Date.now();

  const actionable = consolidated.items.filter((f) => f.status === "open" || f.status === "in_progress");

  const items: PrioritisedFinding[] = actionable.map((f) => {
    const severity = SEVERITY_WEIGHT[f.severity];
    const proven = f.proven ? 1.5 : 1.0;
    const recency = recencyFactor(f.detectedAt, now);
    const product = f.simulated ? 0.5 : 1.0;
    const priorityScore = Math.round(severity * proven * recency * product);
    return { ...f, priorityScore, factors: { severity, proven, recency, product } };
  });

  items.sort((a, b) => b.priorityScore - a.priorityScore || (a.detectedAt < b.detectedAt ? 1 : -1));

  return {
    items: items.slice(0, limit),
    method: "severity x proven x recency x product (transparent, data-backed)",
    disclaimer:
      "Prioritisation ranks only your own real and simulated findings; it does not " +
      "incorporate external threat feeds or predictive modelling. Demonstration " +
      "(simulated) records are deliberately down-weighted.",
    generatedAt: new Date().toISOString(),
  };
}
