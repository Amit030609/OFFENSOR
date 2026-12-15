import { describe, it, expect } from "vitest";
import { offensorScore, MAX_SCORE, SCORE_MODEL_VERSION } from "../src/score.js";
import type { UnsignedEvidenceRecord, Severity, FindingStatus } from "../src/types.js";

function rec(
  severity: Severity,
  status: FindingStatus,
  proven: boolean,
  opts: { retestPassed?: boolean; withEvidence?: boolean } = {},
): UnsignedEvidenceRecord {
  return {
    schema: "offensor.evidence/v1",
    id: Math.random().toString(36).slice(2),
    asset: "a",
    finding: "f",
    severity,
    status,
    proven,
    evidence: opts.withEvidence ? [{ kind: "note", sha256: "a".repeat(64) }] : [],
    ...(opts.retestPassed !== undefined
      ? { retest: { passed: opts.retestPassed, rounds: 1 } }
      : {}),
  };
}

describe("offensorScore", () => {
  it("an empty set scores the maximum with zero evidence coverage", () => {
    const s = offensorScore([]);
    expect(s.score).toBe(MAX_SCORE);
    expect(s.evidenceCoverage).toBe(0);
    expect(s.modelVersion).toBe(SCORE_MODEL_VERSION);
  });

  it("an open proven critical costs its full weight", () => {
    expect(offensorScore([rec("critical", "open", true)]).score).toBe(600);
  });

  it("an open unproven finding costs half", () => {
    expect(offensorScore([rec("critical", "open", false)]).score).toBe(800);
  });

  it("a retest-verified fix costs nothing", () => {
    const s = offensorScore([rec("critical", "fixed", true, { retestPassed: true })]);
    expect(s.score).toBe(MAX_SCORE);
    expect(s.verifiedFixed).toBe(1);
  });

  it("a claimed-but-unverified fix still carries a quarter weight", () => {
    expect(offensorScore([rec("critical", "fixed", true, { retestPassed: false })]).score).toBe(
      900,
    );
  });

  it("an accepted risk costs half weight", () => {
    expect(offensorScore([rec("critical", "accepted", true)]).score).toBe(800);
  });

  it("info findings never move the score", () => {
    expect(offensorScore([rec("info", "open", true)]).score).toBe(MAX_SCORE);
  });

  it("clamps to zero rather than going negative", () => {
    const many = Array.from({ length: 10 }, () => rec("critical", "open", true));
    expect(offensorScore(many).score).toBe(0);
  });

  it("reports transparent components", () => {
    const s = offensorScore([
      rec("high", "open", true, { withEvidence: true }),
      rec("low", "open", false),
    ]);
    expect(s.findings).toBe(2);
    expect(s.openProven).toBe(1);
    expect(s.bySeverity.high).toBe(1);
    expect(s.bySeverity.low).toBe(1);
    expect(s.evidenceCoverage).toBe(0.5);
  });
});
