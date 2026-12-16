/**
 * DarkWatch canonical data model.
 *
 * The directive (§13) requires a canonical model that clearly distinguishes
 * assessment findings, threat-intelligence records, exposure alerts, IOCs,
 * confirmed incidents, provider-reported claims, analyst conclusions and
 * AI inferences — each carrying source provenance, timestamps, severity (the
 * business impact) and confidence (the reliability), which are never conflated.
 */

/** The intelligence categories a monitor can subscribe to and a record belongs to. */
export type IntelCategory =
  | "dark_web_exposure"
  | "deep_web_intel"
  | "credential_exposure"
  | "ransomware_leak"
  | "brand_protection"
  | "threat_actor"
  | "supply_chain"
  | "ioc";

export const INTEL_CATEGORIES: IntelCategory[] = [
  "dark_web_exposure", "deep_web_intel", "credential_exposure", "ransomware_leak",
  "brand_protection", "threat_actor", "supply_chain", "ioc",
];

/** What KIND of record this is — keeps claims, corroboration and inference distinct. */
export type RecordType =
  | "exposure_alert"
  | "provider_claim"
  | "ioc"
  | "corroborated_incident"
  | "analyst_conclusion"
  | "ai_inference";

export const RECORD_TYPES: RecordType[] = [
  "exposure_alert", "provider_claim", "ioc", "corroborated_incident", "analyst_conclusion", "ai_inference",
];

/** Business impact. Distinct from confidence. */
export type Severity = "critical" | "high" | "medium" | "low" | "info";
export const SEVERITIES: Severity[] = ["critical", "high", "medium", "low", "info"];

/** Reliability of the intelligence. Distinct from severity. */
export type Confidence = "high" | "medium" | "low" | "unverified";
export const CONFIDENCES: Confidence[] = ["high", "medium", "low", "unverified"];

/** How far the record has been verified. A provider claim is never auto-confirmed. */
export type Verification = "unverified" | "provider_reported" | "corroborated" | "confirmed";
export const VERIFICATIONS: Verification[] = ["unverified", "provider_reported", "corroborated", "confirmed"];

/** Sensitivity of the record's content; drives redaction for lower-privileged roles. */
export type DataClassification = "public" | "restricted" | "sensitive";
export const DATA_CLASSIFICATIONS: DataClassification[] = ["public", "restricted", "sensitive"];

export type MonitorKind =
  | "organisation_name" | "domain" | "brand" | "email_domain"
  | "executive" | "employee" | "supplier" | "ip_range" | "keyword";
export const MONITOR_KINDS: MonitorKind[] = [
  "organisation_name", "domain", "brand", "email_domain",
  "executive", "employee", "supplier", "ip_range", "keyword",
];
/** Kinds that concern a natural person and therefore require a recorded authorisation. */
export const PERSONAL_MONITOR_KINDS: MonitorKind[] = ["executive", "employee"];

/**
 * A non-sensitive indicator. DarkWatch NEVER stores cleartext credentials: an
 * indicator may reference a breach, an exposed (hashed/partial) identifier, a
 * domain, URL, IP, hash, etc. — but a `value` for a password/secret indicator
 * type is refused at ingest.
 */
export interface Indicator {
  type:
    | "domain" | "lookalike_domain" | "url" | "ip" | "email_ref"
    | "file_hash" | "breach_name" | "actor_alias" | "malware" | "cve" | "certificate" | "other";
  value: string;
  note?: string;
}

/** Indicator types that would carry a secret and are therefore disallowed. */
export const FORBIDDEN_INDICATOR_TYPES = new Set<string>([
  "password", "credential", "credential_plaintext", "secret", "cleartext_password", "api_key", "private_key",
]);

export type MonitorStatus = "active" | "paused";
export type ProviderStatus = "not_connected" | "awaiting_credentials" | "connected" | "error" | "disabled";
export type CaseStatus = "open" | "investigating" | "contained" | "resolved" | "false_positive";

export interface Monitor {
  id: string;
  kind: MonitorKind;
  value: string;
  label?: string;
  categories: IntelCategory[];
  status: MonitorStatus;
  consentAck: boolean;
  createdBy?: string;
  createdAt: string;
  updatedAt: string;
}

export interface IntelRecord {
  id: string;
  monitorId?: string;
  category: IntelCategory;
  recordType: RecordType;
  title: string;
  summary?: string;
  providerKey: string;
  sourceRef?: string;
  severity: Severity;
  confidence: Confidence;
  verification: Verification;
  assetRef?: string;
  dataClassification: DataClassification;
  indicators: Indicator[];
  metadata: Record<string, unknown>;
  simulated: boolean;
  firstSeenAt?: string;
  lastSeenAt?: string;
  detectedAt: string;
  createdAt: string;
}

export interface DarkwatchCase {
  id: string;
  title: string;
  status: CaseStatus;
  severity: Severity;
  ownerUserId?: string;
  summary?: string;
  intelIds: string[];
  createdBy?: string;
  createdAt: string;
  updatedAt: string;
}

export interface CaseEvent {
  id: string;
  caseId: string;
  kind: string;
  action?: string;
  detail: Record<string, unknown>;
  actorId?: string;
  actorLabel?: string;
  at: string;
}
