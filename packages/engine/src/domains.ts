/**
 * The six Offensor assessment domains and the assessment pipeline phases.
 * These are the fixed vocabulary that scopes, runs and modules are keyed on.
 */

export const DOMAINS = [
  "web_api", // Web & API
  "identity_cloud", // Identity & Cloud
  "ai_agents", // AI Agents
  "quantum_exposure", // Quantum Exposure
  "human_layer", // Human Layer
  "ot_ics", // OT & Critical Infrastructure
] as const;
export type Domain = (typeof DOMAINS)[number];

export function isDomain(v: string): v is Domain {
  return (DOMAINS as readonly string[]).includes(v);
}

export const DOMAIN_LABELS: Record<Domain, string> = {
  web_api: "Web & API",
  identity_cloud: "Identity & Cloud",
  ai_agents: "AI Agents",
  quantum_exposure: "Quantum Exposure",
  human_layer: "Human Layer",
  ot_ics: "OT & Critical Infrastructure",
};

/** The Engine pipeline, in execution order. */
export const PHASES = ["discover", "assess", "validate", "prove", "remediate", "retest"] as const;
export type Phase = (typeof PHASES)[number];

export function phaseIndex(p: Phase): number {
  return PHASES.indexOf(p);
}
