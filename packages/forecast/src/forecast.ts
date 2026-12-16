/**
 * Forecast generation: assemble a readiness tier, scenario score projections and
 * an exposure outlook from Arena snapshot history and current Proof evidence,
 * then persist an immutable, auditable forecast record.
 *
 * Every forecast is explicitly a set of projections with stated assumptions and
 * a confidence driven by how much history supports it. It is never presented as
 * fact (ADR-0012).
 */

import { type Principal, type TenantContext } from "@offensor/platform-core";
import { withTenant } from "@offensor/data";
import { appendAuditIn } from "@offensor/audit";
import { proofScore } from "@offensor/proof";
import { listSnapshots, postureTrend } from "@offensor/arena";
import { ForecastId } from "./ids.js";
import { classifyTier, TIERS, type Tier } from "./tiers.js";
import { projectScores, confidenceFromSamples, type Confidence, type ScenarioProjection } from "./project.js";
import { exposureOutlook, type ExposureOutlook } from "./exposure.js";

export const DEFAULT_HORIZON_DAYS = 90;

export interface Forecast {
  id: string;
  horizonDays: number;
  method: string;
  tier: Tier;
  tierLabel: string;
  confidence: Confidence;
  basis: { samples: number; latestScore: number; evidenceCoverage: number; from?: string; to?: string };
  projections: ScenarioProjection[];
  exposure: ExposureOutlook;
  assumptions: string[];
  generatedAt: string;
  disclaimer: string;
}

const METHOD = "offensor.forecast/v1";
const DISCLAIMER =
  "This forecast is a set of scenario projections derived from your own posture " +
  "history and current evidence. Projections are probabilistic estimates under " +
  "stated assumptions, not guarantees or statements of fact.";

interface ForecastRow {
  id: string;
  horizon_days: number;
  method: string;
  tier: Tier;
  confidence: Confidence;
  basis: unknown;
  projections: unknown;
  exposure: unknown;
  assumptions: string[];
  created_at: Date;
}

const COLS = "id, horizon_days, method, tier, confidence, basis, projections, exposure, assumptions, created_at";

function toForecast(r: ForecastRow): Forecast {
  const basis = (r.basis && typeof r.basis === "object" ? r.basis : {}) as Forecast["basis"];
  return {
    id: r.id,
    horizonDays: r.horizon_days,
    method: r.method,
    tier: r.tier,
    tierLabel: TIERS[r.tier]?.label ?? r.tier,
    confidence: r.confidence,
    basis,
    projections: (Array.isArray(r.projections) ? r.projections : []) as ScenarioProjection[],
    exposure: (r.exposure && typeof r.exposure === "object" ? r.exposure : {}) as ExposureOutlook,
    assumptions: r.assumptions ?? [],
    generatedAt: r.created_at.toISOString(),
    disclaimer: DISCLAIMER,
  };
}

export async function generateForecast(
  ctx: TenantContext & { principal?: Principal },
  options: { horizonDays?: number } = {},
): Promise<Forecast> {
  const horizonDays = Math.min(Math.max(options.horizonDays ?? DEFAULT_HORIZON_DAYS, 1), 365);

  const [score, snapshots, trend, exposure] = await Promise.all([
    proofScore(ctx),
    listSnapshots(ctx, { limit: 50 }),
    postureTrend(ctx),
    exposureOutlook(ctx, horizonDays),
  ]);

  const history = snapshots.map((s) => ({ score: s.score, at: s.capturedAt }));
  // Seed history with the live score so a projection exists even before any
  // snapshot has been captured (clearly low-confidence in that case).
  const effectiveHistory =
    history.length === 0 ? [{ score: score.score, at: new Date().toISOString() }] : history;

  const tier = classifyTier({
    score: score.score,
    trend: trend.direction,
    evidenceCoverage: score.evidenceCoverage,
    openProven: score.openProven,
  });
  const projections = projectScores(effectiveHistory, horizonDays);
  const confidence = confidenceFromSamples(history.length);

  const assumptions = [
    "Projections assume the stated scenario holds for the whole horizon.",
    history.length < 3
      ? "History is short, so confidence is low; capture more snapshots to firm it up."
      : "Based on your captured snapshot history.",
  ];

  const chronological = [...snapshots].sort((a, b) => new Date(a.capturedAt).getTime() - new Date(b.capturedAt).getTime());
  const basis: Forecast["basis"] = {
    samples: history.length,
    latestScore: score.score,
    evidenceCoverage: score.evidenceCoverage,
    ...(chronological[0] ? { from: chronological[0].capturedAt } : {}),
    ...(chronological[chronological.length - 1] ? { to: chronological[chronological.length - 1]!.capturedAt } : {}),
  };

  const id = ForecastId.generate();
  return withTenant(ctx, async (db) => {
    const row = await db.one<ForecastRow>(
      `INSERT INTO forecasts
         (id, org_id, horizon_days, method, tier, confidence, basis, projections, exposure, assumptions, generated_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8::jsonb,$9::jsonb,$10,$11)
       RETURNING ${COLS}`,
      [
        id,
        ctx.orgId,
        horizonDays,
        METHOD,
        tier,
        confidence,
        JSON.stringify(basis),
        JSON.stringify(projections),
        JSON.stringify(exposure),
        assumptions,
        ctx.principal ? String(ctx.principal.id) : null,
      ],
    );
    await appendAuditIn(db, {
      actor: ctx.principal ?? { label: "forecast" },
      action: "forecast.generate",
      resourceType: "forecast",
      resourceId: id,
      outcome: "success",
      metadata: { horizonDays, tier, confidence, samples: history.length },
    });
    return toForecast(row);
  });
}

export async function getForecast(ctx: TenantContext, id: string): Promise<Forecast | null> {
  return withTenant(ctx, async (db) => {
    const row = await db.maybeOne<ForecastRow>(`SELECT ${COLS} FROM forecasts WHERE id = $1`, [id]);
    return row ? toForecast(row) : null;
  });
}

export async function listForecasts(ctx: TenantContext, limit = 50): Promise<Forecast[]> {
  const lim = Math.min(Math.max(limit, 1), 200);
  return withTenant(ctx, async (db) => {
    const rows = await db.query<ForecastRow>(
      `SELECT ${COLS} FROM forecasts ORDER BY created_at DESC LIMIT ${lim}`,
    );
    return rows.map(toForecast);
  });
}
