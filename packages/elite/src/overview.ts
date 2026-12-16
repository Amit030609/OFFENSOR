/**
 * Engagement overview — the integration point. It rolls up the real work tied to
 * an engagement: the Engine runs executed under its linked authorisation scopes,
 * the findings those runs produced, and the deliverables/milestones recorded.
 * Everything here is derived from live data; nothing is invented.
 */
import { type TenantContext } from "@offensor/platform-core";
import { listRuns, type Run } from "@offensor/engine";
import { getEngagement, type Engagement } from "./engagements.js";
import { listMilestones, type Milestone } from "./milestones.js";
import { listDeliverables, type Deliverable } from "./deliverables.js";

export interface EngagementOverview {
  engagement: Engagement;
  runs: {
    total: number;
    completed: number;
    findings: number;
    gated: number;
    bySeverity: Record<string, number>;
    items: { id: string; name: string; status: string; domain: string; findings: number }[];
  };
  milestones: { total: number; done: number; items: Milestone[] };
  deliverables: { total: number; delivered: number; items: Deliverable[] };
}

const SEVS = ["critical", "high", "medium", "low", "info"] as const;

/** Roll up an engagement's linked Engine runs, findings, milestones and deliverables. */
export async function engagementOverview(ctx: TenantContext, engagementId: string): Promise<EngagementOverview | null> {
  const engagement = await getEngagement(ctx, engagementId);
  if (!engagement) return null;

  const scopeSet = new Set(engagement.scopeIds);
  const [allRuns, milestones, deliverables] = await Promise.all([
    scopeSet.size > 0 ? listRuns(ctx) : Promise.resolve<Run[]>([]),
    listMilestones(ctx, engagementId),
    listDeliverables(ctx, engagementId),
  ]);
  const runs = allRuns.filter((r) => scopeSet.has(r.scopeId));

  const bySeverity: Record<string, number> = { critical: 0, high: 0, medium: 0, low: 0, info: 0 };
  let findings = 0;
  let gated = 0;
  let completed = 0;
  for (const r of runs) {
    if (r.status === "completed") completed += 1;
    findings += r.summary.findings ?? 0;
    gated += r.summary.gated ?? 0;
    const sev = r.summary.bySeverity ?? {};
    for (const k of SEVS) bySeverity[k] = (bySeverity[k] ?? 0) + (sev[k] ?? 0);
  }

  return {
    engagement,
    runs: {
      total: runs.length,
      completed,
      findings,
      gated,
      bySeverity,
      items: runs.map((r) => ({
        id: r.id,
        name: r.name,
        status: r.status,
        domain: r.domain,
        findings: r.summary.findings ?? 0,
      })),
    },
    milestones: {
      total: milestones.length,
      done: milestones.filter((m) => m.status === "done").length,
      items: milestones,
    },
    deliverables: {
      total: deliverables.length,
      delivered: deliverables.filter((d) => d.status === "delivered").length,
      items: deliverables,
    },
  };
}
