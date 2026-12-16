/**
 * Posture snapshots: an append-only, point-in-time capture of a tenant's
 * Offensor Score and finding profile, computed from signed Proof evidence. The
 * snapshot history is the substrate for trend analysis and benchmarking.
 *
 * Snapshots never invent data: they are a projection of the exact evidence that
 * existed at capture time, carried over with the score's evidence-coverage so a
 * high score backed by thin evidence is never overstated.
 */

import { type Principal, type TenantContext } from "@offensor/platform-core";
import { withTenant } from "@offensor/data";
import { appendAuditIn } from "@offensor/audit";
import { proofScore } from "@offensor/proof";
import type { Severity } from "@offensor/evidence-schema";
import { gradeForScore, gradeLabel, type Grade } from "./grade.js";
import { SnapshotId } from "./ids.js";

export interface Snapshot {
  id: string;
  campaignId?: string;
  score: number;
  grade: Grade;
  gradeLabel: string;
  findings: number;
  openProven: number;
  verifiedFixed: number;
  evidenceCoverage: number;
  bySeverity: Record<string, number>;
  capturedAt: string;
  capturedBy?: string;
}

interface SnapshotRow {
  id: string;
  campaign_id: string | null;
  score: number;
  grade: Grade;
  findings: number;
  open_proven: number;
  verified_fixed: number;
  evidence_coverage: string | number;
  by_severity: unknown;
  captured_at: Date;
  captured_by: string | null;
}

const COLS =
  "id, campaign_id, score, grade, findings, open_proven, verified_fixed, " +
  "evidence_coverage, by_severity, captured_at, captured_by";

function toSnapshot(r: SnapshotRow): Snapshot {
  const bySeverity = (r.by_severity && typeof r.by_severity === "object" ? r.by_severity : {}) as Record<string, number>;
  const s: Snapshot = {
    id: r.id,
    score: r.score,
    grade: r.grade,
    gradeLabel: gradeLabel(r.grade),
    findings: r.findings,
    openProven: r.open_proven,
    verifiedFixed: r.verified_fixed,
    evidenceCoverage: typeof r.evidence_coverage === "string" ? Number(r.evidence_coverage) : r.evidence_coverage,
    bySeverity,
    capturedAt: r.captured_at.toISOString(),
  };
  if (r.campaign_id !== null) s.campaignId = r.campaign_id;
  if (r.captured_by !== null) s.capturedBy = r.captured_by;
  return s;
}

/**
 * Capture the current posture as an immutable snapshot. Computes the Offensor
 * Score from current evidence and persists it; optionally tagged to a campaign.
 */
export async function captureSnapshot(
  ctx: TenantContext & { principal?: Principal },
  options: { campaignId?: string } = {},
): Promise<Snapshot> {
  const score = await proofScore(ctx);
  const grade = gradeForScore(score.score);
  const id = SnapshotId.generate();
  return withTenant(ctx, async (db) => {
    const row = await db.one<SnapshotRow>(
      `INSERT INTO arena_snapshots
         (id, org_id, campaign_id, score, grade, findings, open_proven, verified_fixed,
          evidence_coverage, by_severity, captured_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb,$11)
       RETURNING ${COLS}`,
      [
        id,
        ctx.orgId,
        options.campaignId ?? null,
        score.score,
        grade,
        score.findings,
        score.openProven,
        score.verifiedFixed,
        score.evidenceCoverage,
        JSON.stringify(score.bySeverity),
        ctx.principal ? String(ctx.principal.id) : null,
      ],
    );
    // Feed the control-plane benchmark table (latest score per org only).
    await db.query(
      `INSERT INTO benchmark_scores (org_id, score, grade, updated_at)
       VALUES ($1,$2,$3, now())
       ON CONFLICT (org_id) DO UPDATE SET score = EXCLUDED.score, grade = EXCLUDED.grade, updated_at = now()`,
      [ctx.orgId, score.score, grade],
    );
    await appendAuditIn(db, {
      actor: ctx.principal ?? { label: "arena" },
      action: "arena.snapshot.capture",
      resourceType: "arena_snapshot",
      resourceId: id,
      outcome: "success",
      metadata: { score: score.score, grade, findings: score.findings },
    });
    return toSnapshot(row);
  });
}

export async function listSnapshots(
  ctx: TenantContext,
  options: { campaignId?: string; limit?: number } = {},
): Promise<Snapshot[]> {
  const limit = Math.min(Math.max(options.limit ?? 100, 1), 500);
  return withTenant(ctx, async (db) => {
    const rows = options.campaignId
      ? await db.query<SnapshotRow>(
          `SELECT ${COLS} FROM arena_snapshots WHERE campaign_id = $1 ORDER BY captured_at DESC LIMIT ${limit}`,
          [options.campaignId],
        )
      : await db.query<SnapshotRow>(
          `SELECT ${COLS} FROM arena_snapshots ORDER BY captured_at DESC LIMIT ${limit}`,
        );
    return rows.map(toSnapshot);
  });
}

export async function latestSnapshot(ctx: TenantContext): Promise<Snapshot | null> {
  return withTenant(ctx, async (db) => {
    const row = await db.maybeOne<SnapshotRow>(
      `SELECT ${COLS} FROM arena_snapshots ORDER BY captured_at DESC LIMIT 1`,
    );
    return row ? toSnapshot(row) : null;
  });
}

export type TrendDirection = "improving" | "declining" | "flat" | "insufficient_data";

export interface Trend {
  direction: TrendDirection;
  delta: number;
  current?: number;
  previous?: number;
  samples: number;
}

/** Compare the two most recent snapshots to describe the posture trend. */
export async function postureTrend(ctx: TenantContext): Promise<Trend> {
  const recent = await listSnapshots(ctx, { limit: 2 });
  if (recent.length < 2) {
    return {
      direction: "insufficient_data",
      delta: 0,
      samples: recent.length,
      ...(recent[0] ? { current: recent[0].score } : {}),
    };
  }
  const current = recent[0]!.score;
  const previous = recent[1]!.score;
  const delta = current - previous;
  const direction: TrendDirection = delta > 0 ? "improving" : delta < 0 ? "declining" : "flat";
  return { direction, delta, current, previous, samples: recent.length };
}

export type { Severity };
