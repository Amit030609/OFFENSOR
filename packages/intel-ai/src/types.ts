/**
 * AI threat-intelligence layer — shared types.
 *
 * The core idea is EPISTEMIC HONESTY. Every statement a brief makes is typed by
 * how it was reached and cites the real records it rests on:
 *   - `source_fact`         — stated by a single cited source record.
 *   - `correlated_indicator`— the same indicator/asset appears across ≥2 sources.
 *   - `inference`           — a reasoned deduction from the above (e.g. an
 *                             ATT&CK mapping); clearly not a stated fact.
 *   - `hypothesis`          — an explicitly unconfirmed possibility to check.
 * Nothing is asserted that the underlying records do not support; attribution
 * and certainty are never invented.
 */

export type Severity = "critical" | "high" | "medium" | "low" | "info";

/** How a claim was reached — the heart of the no-fabrication guarantee. */
export type ClaimType = "source_fact" | "correlated_indicator" | "inference" | "hypothesis";

export const CLAIM_TYPE_LABELS: Record<ClaimType, string> = {
  source_fact: "Source fact",
  correlated_indicator: "Correlated indicator",
  inference: "Inference",
  hypothesis: "Hypothesis",
};

/** Confidence a claim carries. `unverified` means no corroboration exists. */
export type Confidence = "high" | "medium" | "low" | "unverified";

/** A citation to a real record this analysis rests on. */
export interface SourceRef {
  product: "darkwatch" | "integrations";
  recordId: string;
  label: string;
  /** True when the cited record is demonstration data. */
  simulated: boolean;
}

/** A single ATT&CK technique mapping (always an inference, never a fact). */
export interface AttckMapping {
  techniqueId: string;   // e.g. "T1110"
  name: string;          // e.g. "Brute Force"
  tactic: string;        // e.g. "Credential Access"
  /** Why this mapping was made — the signal in the data that triggered it. */
  rationale: string;
  confidence: Confidence;
}

export interface Claim {
  id: string;
  type: ClaimType;
  statement: string;
  confidence: Confidence;
  citations: SourceRef[];
  /** ATT&CK techniques this claim maps to (inferences). */
  attck: AttckMapping[];
}

/** A cluster of records that share an indicator or asset — a real correlation. */
export interface Correlation {
  key: string;            // the shared value, e.g. "host:web-03" or "acme.example"
  kind: string;           // what the key is, e.g. "asset" or "domain"
  sources: SourceRef[];   // the records that share it (≥2)
  severity: Severity;     // the highest severity among them
  summary: string;
}

export type ModelMode = "deterministic" | "model_assisted";

/** The generated brief — self-contained, typed, cited, auditable. */
export interface Brief {
  id: string;
  kind: "exposure_brief" | "correlation_brief";
  title: string;
  modelMode: ModelMode;
  /** One honest paragraph summarising what the data shows, no more. */
  narrative: string;
  claims: Claim[];
  correlations: Correlation[];
  attckCoverage: AttckCoverageEntry[];
  sourceCount: number;
  simulatedOnly: boolean;
  /** The standing honesty notice shown with every brief. */
  disclaimer: string;
  modelProviderNote: string;
  generatedAt: string;
}

export interface AttckCoverageEntry {
  techniqueId: string;
  name: string;
  tactic: string;
  /** How many claims mapped to this technique. */
  claimCount: number;
  confidence: Confidence;
}

// ---- Model providers ------------------------------------------------------

export type ProviderStatus = "not_configured" | "awaiting_credentials" | "configured" | "error" | "disabled";

export interface ModelProviderDescriptor {
  key: string;
  name: string;
  summary: string;
  /** True for every external model provider — a connection needs credentials. */
  requiresCredentials: boolean;
  note: string;
}

export interface ModelProviderView {
  providerKey: string;
  name: string;
  summary: string;
  requiresCredentials: boolean;
  note: string;
  status: ProviderStatus;
  credentialsProvisioned: boolean;
  /** True when this provider can actually re-narrate a brief. */
  available: boolean;
}

// ---- Persisted brief summary (list view) ----------------------------------

export interface BriefSummary {
  id: string;
  kind: Brief["kind"];
  title: string;
  modelMode: ModelMode;
  sourceCount: number;
  simulatedOnly: boolean;
  generatedBy?: string;
  createdAt: string;
}
