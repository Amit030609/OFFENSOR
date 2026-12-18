/**
 * @offensor/exposure — Continuous Threat Exposure Management (CTEM) + External
 * Attack Surface Management (EASM).
 *
 * A defensive capability: discover the external attack surface (only within a
 * VERIFIED, authorised scope — never third-party infrastructure), prioritise
 * exposures with explainable factors, validate and mobilise remediation, and
 * continuously reassess (including detecting exposures that return). No
 * unauthorised scanning, no fabricated exploitability, no active exploitation;
 * demonstration data is explicitly flagged simulated.
 */
export * from "./types.js";
export * from "./ids.js";
export * from "./scopes.js";
export {
  SOURCE_CATALOGUE, SIMULATED_SOURCE_KEY, getDescriptor,
  ensureSource, listSources, connectSource, disconnectSource, markSourceRun,
} from "./sources.js";
export * from "./surface.js";
export {
  toExposure, upsertExposure, listExposures, getExposure,
  listExposureEvents, addExposureNote,
  type UpsertExposureInput, type ExposureFilter,
} from "./exposures.js";
export * from "./discover.js";
export { simulateDomainSurface } from "./providers/simulated.js";
export * from "./overview.js";
export {
  computeScore, prioritiseExposures, explainExposure, PRIORITISATION_METHOD,
  type ScoreInput, type ScoreResult, type FactorExplanation,
} from "./prioritise.js";
export { validateExposure, mobiliseExposure, verifyRemediation } from "./lifecycle.js";
export { exposureIntelligence, sanitiseEvidenceText } from "./intelligence.js";
