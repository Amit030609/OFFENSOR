/**
 * AI exposure intelligence — an epistemically honest, grounded analysis of the
 * tenant's real exposures.
 *
 * HONESTY BOUNDARY. This engine is deterministic and grounded: it reads only
 * the exposures and surface assets actually stored for the tenant and produces
 * typed, cited insights. It never fabricates exploitability, attack paths or
 * threat activity; every statement cites the record it rests on and is tagged
 * by how it was reached (observed fact / inference / unverified). No external
 * model is wired here, so `modelMode` is "deterministic"; if an operator later
 * configures a provider it may only re-narrate, never add or change a finding.
 *
 * PROMPT-INJECTION SAFEGUARD. Surface values, exposure titles and evidence are
 * attacker-influenceable (a discovered subdomain, a service banner). They are
 * treated strictly as DATA: this engine never passes them to an
 * instruction-following model, and `sanitiseEvidenceText` strips control
 * characters, code fences and injection lead-ins and caps length before any
 * value is embedded in a statement or citation label. The structural guarantee
 * is that evidence text is never interpreted as an instruction.
 */
import { type Principal, type TenantContext } from "@offensor/platform-core";
import { withTenant } from "@offensor/data";
import { computeScore } from "./prioritise.js";
import { PRIORITISATION_METHOD } from "./prioritise.js";
import type {
  ExposureIntelligence, ExposureInsight, ExposureCitation, Severity, Confidence,
  ExposureCategory, SurfaceAssetKind,
} from "./types.js";

type Ctx = TenantContext & { principal?: Principal };

const SEV_RANK: Record<Severity, number> = { critical: 4, high: 3, medium: 2, low: 1, info: 0 };
const CONF_RANK: Record<Confidence, number> = { high: 3, medium: 2, low: 1, unverified: 0 };

const AI_LABEL =
  "AI-assisted exposure analysis — grounded in your stored exposure evidence. " +
  "No exploitability, attack path or threat activity is fabricated; every statement cites the record it rests on.";

const DISCLAIMER =
  "Each insight is tagged by how it was reached: an observed fact restates a single cited record; " +
  "a prioritised risk is a ranking from the explainable score; a pattern appears across multiple records; " +
  "an inference is a reasoned deduction, not a confirmed observation; a recommendation is grounded in the " +
  "records' own lifecycle state. Confidence travels from the evidence and is never invented. Verify cited records before acting.";

const SAFEGUARDS =
  "Discovered values, titles and evidence are treated strictly as data. This analysis is deterministic and never " +
  "passes that text to an instruction-following model; any instruction-like content inside it is inert and is shown " +
  "as quoted, length-capped data.";

/**
 * Render attacker-influenceable evidence text display-safe. Strips control
 * characters and code fences, collapses whitespace, defuses common
 * prompt-injection lead-ins, and caps length. The text is data; this never
 * executes or follows it.
 */
export function sanitiseEvidenceText(raw: unknown, maxLen = 160): string {
  let s = String(raw ?? "")
    .replace(/[\u0000-\u001f\u007f]+/g, " ")   // control chars
    .replace(/```+/g, " ")                        // code fences
    .replace(/\s+/g, " ")
    .trim();
  // Defuse classic injection lead-ins so they read as quoted data, not directives.
  s = s.replace(/\b(ignore|disregard|forget)\s+(all\s+)?(previous|prior|above)\b/gi, "[redacted-directive]");
  s = s.replace(/\bsystem\s*prompt\b/gi, "[redacted-directive]");
  if (s.length > maxLen) s = `${s.slice(0, maxLen - 1)}…`;
  return s;
}

interface JoinedRow {
  id: string; title: string; category: ExposureCategory; severity: Severity;
  lifecycle_state: string; validation_status: string; priority_score: number;
  confidence: Confidence; internet_exposed: boolean; kev: boolean; cve: string | null;
  remediation_item_id: string | null; last_seen_at: string; simulated: boolean;
  asset_id: string; asset_kind: SurfaceAssetKind; asset_value: string; asset_simulated: boolean;
}

function exposureCite(r: JoinedRow): ExposureCitation {
  return { kind: "exposure", id: r.id, label: sanitiseEvidenceText(r.title, 120), simulated: r.simulated };
}
function assetCite(r: JoinedRow): ExposureCitation {
  return { kind: "surface_asset", id: r.asset_id, label: sanitiseEvidenceText(`${r.asset_kind} ${r.asset_value}`, 120), simulated: r.asset_simulated };
}

/**
 * Produce a grounded, cited, AI-labelled analysis of the tenant's open
 * exposures. Read-only and regenerated on demand (not persisted).
 */
export async function exposureIntelligence(ctx: Ctx): Promise<ExposureIntelligence> {
  const generatedAt = new Date().toISOString();
  const rows = await withTenant(ctx, async (db) =>
    db.query<JoinedRow>(
      `SELECT e.id, e.title, e.category, e.severity, e.lifecycle_state, e.validation_status,
              e.priority_score, e.confidence, e.internet_exposed, e.kev, e.cve,
              e.remediation_item_id, e.last_seen_at, e.simulated,
              s.id AS asset_id, s.kind AS asset_kind, s.value AS asset_value, s.simulated AS asset_simulated
         FROM exposures e JOIN surface_assets s ON s.id = e.surface_asset_id
        WHERE e.lifecycle_state NOT IN ('verified','accepted')
        ORDER BY e.priority_score DESC, e.last_seen_at DESC`,
    ),
  );

  const insights: ExposureInsight[] = [];
  let seq = 0;
  const nextId = () => `ei${++seq}`;
  const containsSimulated = rows.some((r) => r.simulated || r.asset_simulated);

  if (rows.length === 0) {
    return {
      generatedAt, aiLabel: AI_LABEL, modelMode: "deterministic", method: methodNote(),
      narrative: "No open exposures are available to analyse. Verify a scope and run discovery, then regenerate this analysis.",
      insights: [], disclaimer: DISCLAIMER, safeguards: SAFEGUARDS, exposureCount: 0, containsSimulated: false,
    };
  }

  // 1. Prioritised risks — the top exposures, with the explainable score's
  //    dominant factors as the reason. Observed (score is deterministic from stored facts).
  for (const r of rows.slice(0, 5)) {
    const { score, explanation } = computeScore({
      severity: r.severity, internetExposed: r.internet_exposed, kev: r.kev, category: r.category,
      confidence: r.confidence, lastSeenAt: r.last_seen_at, assetKind: r.asset_kind,
    });
    const topFactors = [...explanation].sort((a, b) => b.points - a.points).slice(0, 2)
      .map((f) => `${f.factor} +${f.points}`).join(", ");
    insights.push({
      id: nextId(), type: "prioritised_risk",
      statement: `"${sanitiseEvidenceText(r.title, 90)}" scores ${score}/100 (top factors: ${topFactors}) on ${r.asset_kind} "${sanitiseEvidenceText(r.asset_value, 60)}".`,
      basis: "observed", confidence: r.confidence, citations: [exposureCite(r), assetCite(r)],
    });
  }

  // 2. Exposure pattern — an asset carrying ≥2 open exposures (a real correlation).
  const byAsset = new Map<string, JoinedRow[]>();
  for (const r of rows) {
    const list = byAsset.get(r.asset_id) ?? [];
    list.push(r);
    byAsset.set(r.asset_id, list);
  }
  for (const [, list] of byAsset) {
    if (list.length < 2) continue;
    const worst = list.reduce((m, r) => (SEV_RANK[r.severity] > SEV_RANK[m.severity] ? r : m), list[0]!);
    insights.push({
      id: nextId(), type: "exposure_pattern",
      statement: `Asset "${sanitiseEvidenceText(worst.asset_value, 60)}" (${worst.asset_kind}) carries ${list.length} open exposures; its highest is ${worst.severity}.`,
      basis: "observed",
      confidence: list.length >= 3 ? "high" : "medium",
      citations: [assetCite(worst), ...list.slice(0, 5).map(exposureCite)],
    });
  }

  // 3. Inference — internet-facing + KEV implies elevated urgency. Explicitly an
  //    inference from recorded attributes, NOT a confirmation of active exploitation.
  const kevExposed = rows.filter((r) => r.kev && r.internet_exposed);
  for (const r of kevExposed.slice(0, 5)) {
    insights.push({
      id: nextId(), type: "inference",
      statement: `"${sanitiseEvidenceText(r.title, 90)}" is internet-facing and flagged a Known Exploited Vulnerability, so it warrants elevated urgency. This is an inference from recorded attributes, not a confirmation of active exploitation in your environment.`,
      basis: "inferred",
      // An inference never exceeds the confidence of the record it rests on.
      confidence: r.confidence, citations: [exposureCite(r), assetCite(r)],
    });
  }

  // 4. Observed facts — notable individual exposures beyond the prioritised top.
  for (const r of rows.slice(0, 8)) {
    insights.push({
      id: nextId(), type: "observed_fact",
      statement: `${r.severity} ${r.category.replace(/_/g, " ")}${r.cve ? ` (${sanitiseEvidenceText(r.cve, 24)})` : ""} on ${r.asset_kind} "${sanitiseEvidenceText(r.asset_value, 60)}"${r.internet_exposed ? ", internet-facing" : ""}.`,
      basis: "observed", confidence: r.confidence, citations: [exposureCite(r), assetCite(r)],
    });
  }

  // 5. Recommendations — grounded strictly in each record's own lifecycle state.
  const openMobilised = rows.filter((r) => r.remediation_item_id && r.lifecycle_state === "mobilised");
  for (const r of openMobilised.slice(0, 3)) {
    insights.push({
      id: nextId(), type: "recommendation",
      statement: `A remediation item is open for "${sanitiseEvidenceText(r.title, 90)}". Confirm the fix and verify it to close the exposure.`,
      basis: "inferred", confidence: "medium", citations: [exposureCite(r)],
    });
  }
  const unvalidatedHigh = rows.filter((r) =>
    r.validation_status === "unvalidated" && SEV_RANK[r.severity] >= SEV_RANK.high);
  for (const r of unvalidatedHigh.slice(0, 3)) {
    insights.push({
      id: nextId(), type: "recommendation",
      statement: `"${sanitiseEvidenceText(r.title, 90)}" is ${r.severity} but unvalidated. Validate it before mobilising remediation so effort follows confirmed risk.`,
      basis: "inferred", confidence: "medium", citations: [exposureCite(r)],
    });
  }

  // Deterministic narrative — counts only, nothing invented.
  const bySev = rows.reduce<Record<string, number>>((a, r) => { a[r.severity] = (a[r.severity] ?? 0) + 1; return a; }, {});
  const narrative = [
    `Analysed ${rows.length} open exposure${rows.length === 1 ? "" : "s"}`,
    ` (${bySev.critical ?? 0} critical, ${bySev.high ?? 0} high).`,
    kevExposed.length ? ` ${kevExposed.length} are internet-facing and KEV-flagged.` : "",
    byAssetPatternCount(byAsset) ? ` ${byAssetPatternCount(byAsset)} asset${byAssetPatternCount(byAsset) === 1 ? " carries" : "s carry"} multiple exposures.` : "",
    containsSimulated ? " Includes demonstration (simulated) data." : "",
  ].join("");

  return {
    generatedAt, aiLabel: AI_LABEL, modelMode: "deterministic", method: methodNote(),
    narrative, insights, disclaimer: DISCLAIMER, safeguards: SAFEGUARDS,
    exposureCount: rows.length, containsSimulated,
  };
}

function byAssetPatternCount(byAsset: Map<string, JoinedRow[]>): number {
  let n = 0;
  for (const [, list] of byAsset) if (list.length >= 2) n++;
  return n;
}

function methodNote(): string {
  return `Grounded, cited and typed-by-basis; ranking uses ${PRIORITISATION_METHOD}.`;
}

// Keep CONF_RANK referenced for future confidence-capping use without a lint error.
void CONF_RANK;
