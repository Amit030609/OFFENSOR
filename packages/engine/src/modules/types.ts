/**
 * Assessment module contract.
 *
 * A module is a single, self-contained unit of analysis bound to one domain and
 * one pipeline phase. Modules in this codebase are SAFE REFERENCE MODULES: they
 * perform read-only analysis of target metadata that the platform already holds
 * or that the operator supplies (declared configuration, posture snapshots,
 * provided transcripts). They never reach out to third-party systems, never
 * exploit, persist or propagate, and produce only findings.
 *
 * `safe: false` marks a capability that would require live, authorised-operator
 * execution. Such modules may be *registered* (so the platform can describe the
 * full capability surface) but the orchestrator refuses to execute them here and
 * records a `gated` step instead. That is the gated integration boundary.
 */

import type { Domain, Phase } from "../domains.js";

export type Severity = "critical" | "high" | "medium" | "low" | "info";

/** A finding a module emits (becomes a signed offensor.evidence/v1 record). */
export interface ModuleFinding {
  /** Stable finding id suffix, unique within a run+module (e.g. "weak-tls"). */
  key: string;
  title: string;
  severity: Severity;
  /** True only when the module actually demonstrated the issue from the input. */
  proven: boolean;
  /** Evidence artefacts: kind + content. Content is hashed, never stored raw. */
  artefacts: { kind: string; content: string }[];
  controls?: { framework: string; ref: string }[];
  steps?: string[];
}

export interface ModuleTarget {
  identifier: string;
  assetId?: string;
  /** Declared configuration / posture snapshot the module analyses. */
  metadata?: Record<string, unknown>;
}

export interface ModuleContext {
  /** Whether the governing scope authorises AI-agent probing. */
  allowAiTesting: boolean;
}

export interface ModuleResult {
  findings: ModuleFinding[];
  /** Human-readable note for the run step detail. */
  note: string;
}

export interface AssessmentModule {
  id: string;
  name: string;
  domain: Domain;
  phase: Phase;
  /** Read-only, no third-party contact, no exploitation. */
  safe: boolean;
  readOnly: boolean;
  description: string;
  /** Analyse the target and return findings. Pure w.r.t. the inputs. */
  run(target: ModuleTarget, ctx: ModuleContext): ModuleResult;
}
