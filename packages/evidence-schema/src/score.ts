/**
 * Offensor Score — a DOCUMENTED REFERENCE posture model, v1.
 *
 * IMPORTANT (honesty): this is an open, deterministic reference model defined by
 * Offensor, NOT an industry standard and NOT a certification. It summarises the
 * exposure described by a set of Evidence records into a single 0–1000 figure
 * (higher = stronger posture) plus transparent components, so the number can
 * always be traced back to the findings that produced it. It does not assert
 * that a system is "secure"; it only reflects what the supplied evidence shows.
 *
 * The model operates purely on record fields; it performs no I/O and no crypto.
 * Callers that care about trust should verify records (see `verifyRecord`)
 * before scoring, and pass only verified records in.
 */

import type { EvidenceRecord, Severity, UnsignedEvidenceRecord } from "./types.js";

export const SCORE_MODEL_VERSION = "offensor.score/v1" as const;
export const MAX_SCORE = 1000 as const;

/** Base penalty weight per severity for an open, proven finding. */
const SEVERITY_WEIGHT: Record<Severity, number> = {
  critical: 400,
  high: 200,
  medium: 80,
  low: 20,
  info: 0,
};

type ScorableRecord = UnsignedEvidenceRecord | EvidenceRecord;

/**
 * Status multipliers applied to the base severity weight:
 * - open + proven:        full weight (validated, exploitable, unremediated)
 * - open + not proven:    half weight (suspected, not yet validated)
 * - fixed + retest passed: 0 (remediation verified by retest)
 * - fixed, no passing retest: quarter weight (claimed fixed, unverified)
 * - accepted:             half weight (risk acknowledged but still present)
 */
function penaltyFor(record: ScorableRecord): number {
  const base = SEVERITY_WEIGHT[record.severity];
  if (base === 0) return 0;

  switch (record.status) {
    case "open":
      return record.proven ? base : base * 0.5;
    case "fixed":
      return record.retest?.passed ? 0 : base * 0.25;
    case "accepted":
      return base * 0.5;
    default:
      return base;
  }
}

export interface ScoreComponents {
  modelVersion: typeof SCORE_MODEL_VERSION;
  score: number;
  /** Total findings scored. */
  findings: number;
  /** Count of findings that are open AND proven. */
  openProven: number;
  /** Count of findings whose remediation is retest-verified. */
  verifiedFixed: number;
  /** Sum of penalties before clamping. */
  rawPenalty: number;
  /** Per-severity count of findings. */
  bySeverity: Record<Severity, number>;
  /**
   * Fraction (0–1) of findings carrying at least one evidence artefact. A high
   * score with low evidence coverage is weaker than the number alone suggests;
   * callers should surface this alongside the score.
   */
  evidenceCoverage: number;
}

/**
 * Compute the reference Offensor Score for a set of records.
 * An empty set scores MAX_SCORE (nothing proven against the asset) with zero
 * evidence coverage — the two together, not the score alone, tell the story.
 */
export function offensorScore(records: readonly ScorableRecord[]): ScoreComponents {
  const bySeverity: Record<Severity, number> = {
    critical: 0,
    high: 0,
    medium: 0,
    low: 0,
    info: 0,
  };

  let rawPenalty = 0;
  let openProven = 0;
  let verifiedFixed = 0;
  let withEvidence = 0;

  for (const r of records) {
    bySeverity[r.severity] += 1;
    rawPenalty += penaltyFor(r);
    if (r.status === "open" && r.proven) openProven += 1;
    if (r.status === "fixed" && r.retest?.passed) verifiedFixed += 1;
    if (r.evidence.length > 0) withEvidence += 1;
  }

  const score = Math.max(0, Math.min(MAX_SCORE, Math.round(MAX_SCORE - rawPenalty)));
  const evidenceCoverage = records.length === 0 ? 0 : withEvidence / records.length;

  return {
    modelVersion: SCORE_MODEL_VERSION,
    score,
    findings: records.length,
    openProven,
    verifiedFixed,
    rawPenalty,
    bySeverity,
    evidenceCoverage,
  };
}
