/**
 * Exposure prioritisation — an explainable score that goes beyond CVSS. The
 * score is the SUM of five transparent factors (max 100 points); every exposure
 * carries the points each factor contributed, so a customer can see exactly why
 * one exposure outranks another. There is no hidden model and no fabricated
 * exploitability: the exploit factor rewards only an evidence-backed KEV flag,
 * and simulated records are not inflated.
 *
 *   priorityScore = severity(0-40) + internetExposure(0-15) + exploit(0-25)
 *                 + assetCriticality(0-12) + confidenceFreshness(0-8)
 */
import { type Principal, type TenantContext } from "@offensor/platform-core";
import { withTenant } from "@offensor/data";
import { recordEventIn, toExposure } from "./exposures.js";
import type { Exposure, Severity, Confidence, ExposureCategory, SurfaceAssetKind, PriorityFactors } from "./types.js";

type Ctx = TenantContext & { principal?: Principal };

const SEVERITY_POINTS: Record<Severity, number> = { critical: 40, high: 30, medium: 18, low: 8, info: 3 };
const CONFIDENCE_WEIGHT: Record<Confidence, number> = { high: 1.0, medium: 0.75, low: 0.5, unverified: 0.3 };
// Assets closer to live service carry more weight than a bare domain/cert record.
const ASSET_CRITICALITY: Record<SurfaceAssetKind, number> = {
  service: 12, web_endpoint: 12, host: 10, cloud_resource: 10, ip: 8, subdomain: 7, domain: 5, certificate: 5,
};

export interface FactorExplanation { factor: string; points: number; reason: string }
export interface ScoreResult { score: number; factors: PriorityFactors; explanation: FactorExplanation[] }

export interface ScoreInput {
  severity: Severity;
  internetExposed: boolean;
  kev: boolean;
  category: ExposureCategory;
  confidence: Confidence;
  lastSeenAt: string;
  assetKind: SurfaceAssetKind;
  simulated?: boolean;
}

function freshnessWeight(lastSeenAt: string, now: number): number {
  const ageDays = (now - new Date(lastSeenAt).getTime()) / 86_400_000;
  if (ageDays <= 7) return 1.0;
  if (ageDays <= 30) return 0.85;
  if (ageDays <= 90) return 0.6;
  return 0.4;
}

/** Compute an explainable priority score for one exposure. Pure and deterministic. */
export function computeScore(input: ScoreInput, now = Date.now()): ScoreResult {
  const explanation: FactorExplanation[] = [];

  const severity = SEVERITY_POINTS[input.severity];
  explanation.push({ factor: "severity", points: severity, reason: `Severity is ${input.severity}.` });

  const internetExposure = input.internetExposed ? 15 : 5;
  explanation.push({ factor: "internetExposure", points: internetExposure, reason: input.internetExposed ? "Reachable from the public internet." : "Not directly internet-facing." });

  // Exploit factor: only an evidence-backed KEV earns the top band. A known-vuln
  // category without a KEV flag earns a modest amount; nothing is invented.
  let exploit: number;
  let exploitReason: string;
  if (input.kev) { exploit = 25; exploitReason = "Flagged as a Known Exploited Vulnerability (evidence-backed)."; }
  else if (input.category === "known_vulnerability") { exploit = 12; exploitReason = "A known vulnerability, but not flagged known-exploited."; }
  else if (input.category === "exposed_admin_interface" || input.category === "open_port") { exploit = 10; exploitReason = "An exposed interface/port that materially widens the attack surface."; }
  else { exploit = 4; exploitReason = "No exploit intelligence associated."; }
  explanation.push({ factor: "exploit", points: exploit, reason: exploitReason });

  const assetCriticality = ASSET_CRITICALITY[input.assetKind] ?? 5;
  explanation.push({ factor: "assetCriticality", points: assetCriticality, reason: `Affected asset is a ${input.assetKind}.` });

  const cf = CONFIDENCE_WEIGHT[input.confidence] * freshnessWeight(input.lastSeenAt, now);
  const confidenceFreshness = Math.round(cf * 8);
  explanation.push({ factor: "confidenceFreshness", points: confidenceFreshness, reason: `Confidence is ${input.confidence}; evidence freshness factored in.` });

  const score = severity + internetExposure + exploit + assetCriticality + confidenceFreshness;
  const factors: PriorityFactors = { severity, internetExposure, exploit, assetCriticality, confidence: confidenceFreshness };
  return { score, factors, explanation };
}

export const PRIORITISATION_METHOD =
  "severity(0-40) + internet exposure(0-15) + exploit intel(0-25) + asset criticality(0-12) + confidence & freshness(0-8); explainable, evidence-backed, no external predictive modelling";

/**
 * Recompute priority for every open exposure, transition `discovered`→
 * `prioritised`, and write a score_change event when the score moves. Returns
 * the number of exposures rescored.
 */
export async function prioritiseExposures(ctx: Ctx): Promise<{ rescored: number }> {
  return withTenant(ctx, async (db) => {
    const rows = await db.query<{
      id: string; severity: Severity; internet_exposed: boolean; kev: boolean; category: ExposureCategory;
      confidence: Confidence; last_seen_at: string; priority_score: number; lifecycle_state: string;
      simulated: boolean; asset_kind: SurfaceAssetKind;
    }>(
      `SELECT e.id, e.severity, e.internet_exposed, e.kev, e.category, e.confidence, e.last_seen_at,
              e.priority_score, e.lifecycle_state, e.simulated, s.kind AS asset_kind
       FROM exposures e JOIN surface_assets s ON s.id = e.surface_asset_id
       WHERE e.lifecycle_state NOT IN ('verified','accepted')`,
    );
    const now = Date.now();
    let rescored = 0;
    for (const r of rows) {
      const { score, factors } = computeScore({
        severity: r.severity, internetExposed: r.internet_exposed, kev: r.kev, category: r.category,
        confidence: r.confidence, lastSeenAt: r.last_seen_at, assetKind: r.asset_kind, simulated: r.simulated,
      }, now);
      const changed = score !== r.priority_score;
      const newState = r.lifecycle_state === "discovered" ? "prioritised" : r.lifecycle_state;
      await db.query(
        `UPDATE exposures SET priority_score = $2, factors = $3::jsonb, lifecycle_state = $4, updated_at = now() WHERE id = $1`,
        [r.id, score, JSON.stringify(factors), newState],
      );
      if (changed) {
        await recordEventIn(db, ctx, ctx.orgId, r.id, "score_change",
          { from: r.priority_score, to: score, factors }, r.lifecycle_state, newState);
        rescored++;
      }
    }
    return { rescored };
  });
}

/** Explain a single exposure's score without persisting anything. */
export async function explainExposure(ctx: Ctx, exposureId: string): Promise<{ exposure: Exposure; result: ScoreResult } | null> {
  return withTenant(ctx, async (db) => {
    const r = await db.maybeOne<{
      id: string; severity: Severity; internet_exposed: boolean; kev: boolean; category: ExposureCategory;
      confidence: Confidence; last_seen_at: string; asset_kind: SurfaceAssetKind;
    } & Record<string, unknown>>(
      `SELECT e.*, s.kind AS asset_kind FROM exposures e JOIN surface_assets s ON s.id = e.surface_asset_id WHERE e.id = $1`,
      [exposureId],
    );
    if (!r) return null;
    const result = computeScore({
      severity: r.severity, internetExposed: r.internet_exposed, kev: r.kev, category: r.category,
      confidence: r.confidence, lastSeenAt: r.last_seen_at, assetKind: r.asset_kind,
    });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return { exposure: toExposure(r as any), result };
  });
}
