/**
 * Exposure outlook: a descriptive measure of current open, proven exposure and
 * an honest statement of how it behaves if left unremediated. This is NOT a
 * breach prediction — it never claims an incident will occur. It quantifies what
 * is demonstrably exposed now and states, plainly, that unremediated exposure
 * persists.
 */

import type { TenantContext } from "@offensor/platform-core";
import { listEvidence } from "@offensor/proof";
import type { Severity } from "@offensor/evidence-schema";

const SEVERITY_WEIGHT: Record<Severity, number> = {
  critical: 5,
  high: 4,
  medium: 3,
  low: 2,
  info: 1,
};

export interface ExposureOutlook {
  openProven: number;
  bySeverity: Record<string, number>;
  /** Weighted sum of open, proven findings by severity. A current measure. */
  exposureIndex: number;
  horizonDays: number;
  statement: string;
  disclaimer: string;
}

/**
 * Summarise current open & proven exposure. Reads only current evidence
 * versions through Proof (RLS-scoped).
 */
export async function exposureOutlook(ctx: TenantContext, horizonDays: number): Promise<ExposureOutlook> {
  const page = await listEvidence(ctx, { status: "open", limit: 500 });
  const proven = page.items.filter((e) => e.proven);

  const bySeverity: Record<string, number> = {};
  let index = 0;
  for (const e of proven) {
    bySeverity[e.severity] = (bySeverity[e.severity] ?? 0) + 1;
    index += SEVERITY_WEIGHT[e.severity as Severity] ?? 1;
  }

  const statement =
    proven.length === 0
      ? "No open, proven findings. There is no demonstrated exposure to carry forward."
      : `${proven.length} open, proven finding(s) represent demonstrated exposure that persists until remediated and retest-verified.`;

  return {
    openProven: proven.length,
    bySeverity,
    exposureIndex: index,
    horizonDays,
    statement,
    disclaimer:
      "Exposure reflects findings demonstrated by signed evidence today. It describes current, " +
      "unremediated exposure over the horizon — it does not predict that an incident will occur.",
  };
}
