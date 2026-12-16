/**
 * @offensor/trust
 *
 * Offensor Trust Centre: the governance and assurance layer. A per-org trust
 * profile, the testing-authorisations surface (read from Engine scopes — not
 * duplicated), immutable risk-acceptance decisions tied to findings/evidence,
 * and immutable assurance documents that snapshot evidence-backed posture.
 *
 * Honesty: assurance documents record only what signed evidence substantiates
 * and never assert certification; risk decisions are never deleted, only
 * transitioned (audited).
 */
export { RiskAcceptanceId, AssuranceDocId } from "./ids.js";
export { getTrustProfile, upsertTrustProfile, type TrustProfile, type ProfileInput } from "./profile.js";
export {
  acceptRisk,
  withdrawRiskAcceptance,
  listRiskAcceptances,
  type RiskAcceptance,
  type RiskStatus,
  type AcceptRiskInput,
} from "./risk.js";
export { listAuthorizations, type AuthorizationView, type AuthorizationsSummary } from "./authorizations.js";
export {
  generateAssuranceDoc,
  listAssuranceDocs,
  getAssuranceDoc,
  type AssuranceDocument,
  type AssuranceContent,
} from "./assurance.js";
