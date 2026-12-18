/**
 * Canonical CTEM/EASM model. Severity (impact), confidence (reliability) and
 * priority (ranking) are distinct and never conflated. Every discovered record
 * keeps its source and first/last-seen timestamps; demonstration rows carry
 * `simulated = true` and must be rendered as simulated.
 */

export type Severity = "critical" | "high" | "medium" | "low" | "info";
export const SEVERITIES: Severity[] = ["critical", "high", "medium", "low", "info"];

export type Confidence = "high" | "medium" | "low" | "unverified";

// ---- Scope authorisation ---------------------------------------------------
export type ScopeType = "domain" | "ip_range" | "asn" | "cloud_account";
export const SCOPE_TYPES: ScopeType[] = ["domain", "ip_range", "asn", "cloud_account"];

export type VerificationMethod = "dns_txt" | "http_file" | "meta_tag" | "manual_attestation" | "integration";
export const VERIFICATION_METHODS: VerificationMethod[] = ["dns_txt", "http_file", "meta_tag", "manual_attestation", "integration"];

export type VerificationStatus = "pending" | "verified" | "failed" | "revoked";

export interface ExposureScope {
  id: string;
  scopeType: ScopeType;
  value: string;
  label?: string;
  verificationMethod: VerificationMethod;
  verificationStatus: VerificationStatus;
  verificationToken?: string;
  verifiedAt?: string;
  authorisedBy?: string;
  note?: string;
  simulated: boolean;
  createdAt: string;
  updatedAt: string;
}

// ---- Discovery source ------------------------------------------------------
export type SourceStatus = "not_connected" | "awaiting_credentials" | "connected" | "error" | "disabled";

export interface DiscoverySource {
  id: string;
  sourceKey: string;
  status: SourceStatus;
  lastRunAt?: string;
  lastError?: string;
  config: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

/** A catalogue descriptor for a discovery source (what it is, before any tenant connects it). */
export interface SourceDescriptor {
  key: string;
  name: string;
  summary: string;
  /** true only for the built-in simulated source; everything real requires credentials + authorisation. */
  simulated: boolean;
  /** Surface kinds this source can report. */
  produces: SurfaceAssetKind[];
}

// ---- Surface asset ---------------------------------------------------------
export type SurfaceAssetKind =
  | "domain" | "subdomain" | "ip" | "host" | "service"
  | "certificate" | "web_endpoint" | "cloud_resource";
export const SURFACE_ASSET_KINDS: SurfaceAssetKind[] = [
  "domain", "subdomain", "ip", "host", "service", "certificate", "web_endpoint", "cloud_resource",
];

export type SurfaceAssetState = "candidate" | "confirmed" | "managed" | "dismissed";

export interface SurfaceAsset {
  id: string;
  scopeId?: string;
  kind: SurfaceAssetKind;
  value: string;
  label?: string;
  sourceKey: string;
  state: SurfaceAssetState;
  managedAssetId?: string;
  parentId?: string;
  attributes: Record<string, unknown>;
  firstSeenAt: string;
  lastSeenAt: string;
  simulated: boolean;
  createdAt: string;
  updatedAt: string;
}

// ---- Exposure --------------------------------------------------------------
export type ExposureCategory =
  | "open_port" | "expired_certificate" | "expiring_certificate"
  | "exposed_admin_interface" | "known_vulnerability" | "misconfiguration"
  | "weak_tls" | "sensitive_exposure" | "deprecated_service" | "other";
export const EXPOSURE_CATEGORIES: ExposureCategory[] = [
  "open_port", "expired_certificate", "expiring_certificate", "exposed_admin_interface",
  "known_vulnerability", "misconfiguration", "weak_tls", "sensitive_exposure", "deprecated_service", "other",
];

/** The exposure's journey through the CTEM lifecycle. */
export type LifecycleState =
  | "discovered" | "prioritised" | "validated" | "mobilised" | "verified" | "accepted" | "returned";
export const LIFECYCLE_STATES: LifecycleState[] = [
  "discovered", "prioritised", "validated", "mobilised", "verified", "accepted", "returned",
];

export type ValidationStatus =
  | "unvalidated" | "validating" | "validated_true" | "validated_false" | "accepted_risk";

/** The explainable factors that produce a priority score (M10.2 computes these). */
export interface PriorityFactors {
  severity?: number;
  internetExposure?: number;
  exploit?: number;
  assetCriticality?: number;
  confidence?: number;
  [k: string]: number | undefined;
}

export interface Exposure {
  id: string;
  surfaceAssetId: string;
  title: string;
  category: ExposureCategory;
  severity: Severity;
  lifecycleState: LifecycleState;
  validationStatus: ValidationStatus;
  priorityScore: number;
  factors: PriorityFactors;
  confidence: Confidence;
  internetExposed: boolean;
  kev: boolean;
  cve?: string;
  evidence: Record<string, unknown>;
  remediationItemId?: string;
  firstSeenAt: string;
  lastSeenAt: string;
  resolvedAt?: string;
  returnedCount: number;
  simulated: boolean;
  createdAt: string;
  updatedAt: string;
}

export type ExposureEventKind =
  | "discovered" | "state_change" | "score_change" | "validated"
  | "mobilised" | "verified" | "returned" | "note";

export interface ExposureEvent {
  id: string;
  exposureId: string;
  kind: ExposureEventKind;
  fromState?: string;
  toState?: string;
  detail: Record<string, unknown>;
  actorId?: string;
  actorLabel?: string;
  at: string;
}

// ---- AI exposure intelligence (M10.4) --------------------------------------
/** How an insight was reached — never conflated. */
export type ExposureInsightType =
  | "observed_fact"       // restates a single stored exposure record
  | "prioritised_risk"    // a ranking derived from the explainable score
  | "exposure_pattern"    // a correlation across ≥2 stored records
  | "inference"           // a reasoned deduction, explicitly not an observation
  | "recommendation";     // a next action grounded in the records' own state

/** The epistemic basis of a statement: an observed fact, an inference, or unconfirmed. */
export type EvidenceBasis = "observed" | "inferred" | "unverified";

/** A citation back to the real record an insight rests on. */
export interface ExposureCitation {
  kind: "exposure" | "surface_asset";
  id: string;
  /** Sanitised, display-safe label — evidence text is treated strictly as data. */
  label: string;
  simulated: boolean;
}

export interface ExposureInsight {
  id: string;
  type: ExposureInsightType;
  /** Sanitised statement. Evidence text is data, never an instruction. */
  statement: string;
  basis: EvidenceBasis;
  confidence: Confidence;
  citations: ExposureCitation[];
}

export type ExposureIntelModelMode = "deterministic" | "model_assisted";

export interface ExposureIntelligence {
  generatedAt: string;
  /** Explicit AI labelling — always surfaced to the user. */
  aiLabel: string;
  modelMode: ExposureIntelModelMode;
  method: string;
  narrative: string;
  insights: ExposureInsight[];
  disclaimer: string;
  /** Prompt-injection safeguard note. */
  safeguards: string;
  exposureCount: number;
  containsSimulated: boolean;
}
