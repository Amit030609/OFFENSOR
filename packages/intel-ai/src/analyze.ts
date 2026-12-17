/**
 * The deterministic analysis engine.
 *
 * Given the real signals gathered from the tenant, it produces a typed, cited
 * analysis WITHOUT a language model and WITHOUT inventing anything:
 *   - source_fact         — each notable finding, citing its own record.
 *   - correlated_indicator— an indicator/asset shared by ≥2 records.
 *   - inference           — an ATT&CK technique that several signals map to.
 *   - hypothesis          — an explicitly unconfirmed implication to verify.
 * Confidence travels from the evidence: a single unverified record stays
 * unverified; corroboration across sources raises it; an inference never
 * exceeds the confidence of the mapping that produced it.
 */
import type {
  Claim, Confidence, Correlation, Severity, AttckMapping, AttckCoverageEntry, SourceRef,
} from "./types.js";
import type { NormalizedSignal } from "./gather.js";
import { mapAttck } from "./attack.js";

const SEV_RANK: Record<Severity, number> = { critical: 4, high: 3, medium: 2, low: 1, info: 0 };

function refOf(s: NormalizedSignal): SourceRef {
  return { product: s.product, recordId: s.recordId, label: s.title, simulated: s.simulated };
}

export interface Analysis {
  claims: Claim[];
  correlations: Correlation[];
  attckCoverage: AttckCoverageEntry[];
  narrative: string;
  sourceCount: number;
  simulatedOnly: boolean;
}

export function analyze(signals: NormalizedSignal[]): Analysis {
  const claims: Claim[] = [];
  let seq = 0;
  const nextId = () => `c${++seq}`;

  // ---- 1. Correlations: a shared indicator/asset across ≥2 distinct records.
  const clusters = new Map<string, { kind: string; value: string; signals: NormalizedSignal[] }>();
  for (const s of signals) {
    const keys: { kind: string; value: string }[] = [];
    if (s.assetRef) keys.push({ kind: "asset", value: s.assetRef });
    for (const i of s.indicators) {
      if (i.type === "asset") continue; // already covered by assetRef
      keys.push({ kind: i.type, value: i.value });
    }
    for (const k of keys) {
      const id = `${k.kind}\u0000${k.value.toLowerCase()}`;
      if (!clusters.has(id)) clusters.set(id, { kind: k.kind, value: k.value, signals: [] });
      clusters.get(id)!.signals.push(s);
    }
  }

  const correlations: Correlation[] = [];
  for (const c of clusters.values()) {
    const distinct = Array.from(new Map(c.signals.map((s) => [s.recordId, s])).values());
    if (distinct.length < 2) continue;
    const severity = distinct.reduce<Severity>((m, s) => (SEV_RANK[s.severity] > SEV_RANK[m] ? s.severity : m), "info");
    const sources = distinct.map(refOf);
    correlations.push({
      key: c.value, kind: c.kind, sources, severity,
      summary: `${distinct.length} records reference ${c.kind} "${c.value}".`,
    });
    // Corroboration raises confidence: ≥3 distinct sources → high, else medium.
    const corrConf: Confidence = distinct.length >= 3 ? "high" : "medium";
    claims.push({
      id: nextId(), type: "correlated_indicator",
      statement: `The ${c.kind} "${c.value}" appears across ${distinct.length} independent records (${c.kind === "asset" ? "shared asset" : "shared indicator"}).`,
      confidence: corrConf, citations: sources, attck: [],
    });
  }
  correlations.sort((a, b) => SEV_RANK[b.severity] - SEV_RANK[a.severity]);

  // ---- 2. Source facts: the notable findings themselves (top by severity).
  const ranked = [...signals].sort((a, b) => SEV_RANK[b.severity] - SEV_RANK[a.severity]);
  const topFacts = ranked.slice(0, 12);
  const attckTally = new Map<string, { m: AttckMapping; refs: SourceRef[] }>();
  for (const s of topFacts) {
    const attck = mapAttck({ category: s.category, title: s.title, indicatorTypes: s.indicators.map((i) => i.type) });
    claims.push({
      id: nextId(), type: "source_fact",
      statement: s.title,
      confidence: s.confidence, citations: [refOf(s)], attck,
    });
    for (const m of attck) {
      const e = attckTally.get(m.techniqueId) ?? { m, refs: [] };
      e.refs.push(refOf(s));
      attckTally.set(m.techniqueId, e);
    }
  }

  // ---- 3. Inferences: ATT&CK techniques several signals map to.
  const attckCoverage: AttckCoverageEntry[] = [];
  for (const { m, refs } of attckTally.values()) {
    attckCoverage.push({ techniqueId: m.techniqueId, name: m.name, tactic: m.tactic, claimCount: refs.length, confidence: m.confidence });
    if (refs.length >= 2) {
      claims.push({
        id: nextId(), type: "inference",
        statement: `Multiple signals are consistent with ATT&CK ${m.techniqueId} (${m.name}, ${m.tactic}). This is an inference from the findings, not a confirmed observation.`,
        confidence: m.confidence, citations: refs, attck: [m],
      });
    }
  }
  attckCoverage.sort((a, b) => b.claimCount - a.claimCount);

  // ---- 4. Hypotheses: unconfirmed implications of high-severity correlations.
  for (const corr of correlations.filter((c) => SEV_RANK[c.severity] >= SEV_RANK.high).slice(0, 3)) {
    claims.push({
      id: nextId(), type: "hypothesis",
      statement: `If ${corr.kind} "${corr.key}" is attacker-influenced, the ${corr.sources.length} related findings may share a common cause. Unconfirmed — recommend verifying the records before acting.`,
      confidence: "unverified", citations: corr.sources, attck: [],
    });
  }

  // ---- Narrative: a deterministic, non-fabricated summary.
  const simulatedOnly = signals.length > 0 && signals.every((s) => s.simulated);
  const bySev = signals.reduce<Record<string, number>>((acc, s) => { acc[s.severity] = (acc[s.severity] ?? 0) + 1; return acc; }, {});
  const topTech = attckCoverage.slice(0, 3).map((t) => `${t.techniqueId} ${t.name}`).join(", ");
  const narrative = signals.length === 0
    ? "No exposure or findings are available to analyse yet. Connect sources and ingest data, then regenerate this brief."
    : [
        `Analysed ${signals.length} signal${signals.length === 1 ? "" : "s"}`,
        ` (${bySev.critical ?? 0} critical, ${bySev.high ?? 0} high).`,
        correlations.length ? ` Found ${correlations.length} cross-source correlation${correlations.length === 1 ? "" : "s"}.` : " No cross-source correlations found.",
        topTech ? ` Most-mapped ATT&CK techniques: ${topTech}.` : "",
        simulatedOnly ? " All inputs are demonstration data." : "",
      ].join("");

  return {
    claims, correlations, attckCoverage, narrative,
    sourceCount: signals.length, simulatedOnly,
  };
}
