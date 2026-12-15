/**
 * TypeScript types for the Offensor Evidence Schema (`offensor.evidence/v1`).
 *
 * These mirror `schema/offensor.evidence.v1.json`, which is copied verbatim from
 * https://offensor.com/offensor-evidence-schema.json and is the authoritative
 * contract. If the two ever disagree, the JSON Schema wins and these types are
 * the bug.
 */

export const SCHEMA_ID = "offensor.evidence/v1" as const;

export type Severity = "critical" | "high" | "medium" | "low" | "info";
export type FindingStatus = "open" | "fixed" | "accepted";
export type TechniqueFramework = "MITRE ATT&CK" | "MITRE ATLAS";

export interface Technique {
  framework: TechniqueFramework;
  id: string;
}

export interface Step {
  /** 1-based ordinal of this step in the attack path. */
  n: number;
  /** A single observed action in the proven attack path. */
  action: string;
}

export interface EvidenceItem {
  /** Artefact kind, e.g. "request", "response", "screenshot". */
  kind: string;
  /** Lowercase hex SHA-256 of the artefact. Never the artefact itself. */
  sha256: string;
}

export interface Control {
  framework: string;
  ref: string;
}

export interface Retest {
  passed: boolean;
  rounds: number;
}

export interface Signature {
  alg: "ed25519";
  key_id: string;
  /** Base64 Ed25519 signature over the canonical signing bytes. */
  sig: string;
}

/** A record before it has been signed (no `signature` field). */
export interface UnsignedEvidenceRecord {
  schema: string;
  id: string;
  asset: string;
  finding: string;
  technique?: Technique;
  severity: Severity;
  status: FindingStatus;
  /** True only for exploitable, validated findings. */
  proven: boolean;
  steps?: Step[];
  evidence: EvidenceItem[];
  /** Root hash binding all evidence together (lowercase hex SHA-256). */
  merkle_root?: string;
  controls?: Control[];
  retest?: Retest;
  /** Opaque run reference; carries no calendar date by design. */
  issued?: string;
}

/** A complete, signed Offensor Evidence record. */
export interface EvidenceRecord extends UnsignedEvidenceRecord {
  signature: Signature;
}
