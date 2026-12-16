/**
 * @offensor/forecast
 *
 * Offensor Forecast: explicitly probabilistic posture projections, exposure
 * outlook and readiness tiers, derived from Arena snapshot history and current
 * Proof evidence.
 *
 * Honesty is structural (ADR-0012): every projection carries its assumption, a
 * confidence driven by how much history supports it, and a disclaimer. Nothing
 * here is presented as an established fact about the future, and the exposure
 * outlook never claims an incident will occur.
 */

export { ForecastId } from "./ids.js";
export { classifyTier, TIERS, type Tier, type TierCriteria, type TierInput } from "./tiers.js";
export {
  projectScores,
  dailySlope,
  confidenceFromSamples,
  type Confidence,
  type HistoryPoint,
  type ScenarioProjection,
} from "./project.js";
export { exposureOutlook, type ExposureOutlook } from "./exposure.js";
export {
  generateForecast,
  getForecast,
  listForecasts,
  DEFAULT_HORIZON_DAYS,
  type Forecast,
} from "./forecast.js";
