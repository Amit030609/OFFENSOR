/**
 * MITRE ATT&CK mapping — deterministic, conservative, and always an INFERENCE.
 *
 * Mapping a finding to an ATT&CK technique is a reasoned deduction, never a
 * stated fact, so every mapping this module produces is low/medium confidence
 * and carries a rationale naming the signal that triggered it. The catalogue is
 * deliberately small and specific: we map only where the data clearly supports
 * it and leave everything else unmapped rather than guessing. Technique IDs and
 * names are the real ATT&CK Enterprise identifiers.
 */
import type { AttckMapping, Confidence } from "./types.js";

/** The minimal signal a matcher reads — derived from a real source record. */
export interface AttckSignal {
  category: string;
  title: string;
  indicatorTypes: string[];
}

interface Technique {
  techniqueId: string;
  name: string;
  tactic: string;
  confidence: Confidence;
  /** Returns a rationale string when the technique applies, else null. */
  match: (s: AttckSignal, hay: string) => string | null;
}

const has = (hay: string, ...terms: string[]) => terms.some((t) => hay.includes(t));

const CATALOGUE: Technique[] = [
  {
    techniqueId: "T1110", name: "Brute Force", tactic: "Credential Access", confidence: "medium",
    match: (s, h) => (s.category.includes("authentication") || has(h, "brute", "failed login", "failed admin login", "password spray"))
      ? "Repeated failed authentication is consistent with brute-force or password-spray activity." : null,
  },
  {
    techniqueId: "T1552", name: "Unsecured Credentials", tactic: "Credential Access", confidence: "medium",
    match: (s, h) => (s.category.includes("credential") || has(h, "credential exposure", "exposed credential", "leaked credential"))
      ? "Exposed or leaked credentials correspond to unsecured-credentials exposure." : null,
  },
  {
    techniqueId: "T1078", name: "Valid Accounts", tactic: "Initial Access", confidence: "low",
    match: (_s, h) => has(h, "valid account", "account takeover", "reused password")
      ? "Compromised valid accounts could be used for access; unconfirmed, flagged for review." : null,
  },
  {
    techniqueId: "T1566", name: "Phishing", tactic: "Initial Access", confidence: "medium",
    match: (s, h) => (s.indicatorTypes.includes("lookalike_domain") || has(h, "phishing", "lookalike", "typosquat", "brand impersonation"))
      ? "A lookalike domain or brand impersonation is consistent with phishing infrastructure." : null,
  },
  {
    techniqueId: "T1190", name: "Exploit Public-Facing Application", tactic: "Initial Access", confidence: "low",
    match: (_s, h) => has(h, "public-facing", "exploit public", "rce", "remote code execution", "exposed service", "cve-")
      ? "An exploitable public-facing service may permit initial access; mapping is tentative." : null,
  },
  {
    techniqueId: "T1530", name: "Data from Cloud Storage Object", tactic: "Collection", confidence: "medium",
    match: (s, h) => (has(h, "bucket", "blob", "object storage") && has(h, "public", "unauthenticated", "readable", "open"))
      ? "A publicly readable storage bucket exposes cloud-storage objects to collection." : null,
  },
  {
    techniqueId: "T1071", name: "Application Layer Protocol", tactic: "Command and Control", confidence: "low",
    match: (_s, h) => has(h, "newly-registered domain", "newly registered domain", "beacon", "command and control", "c2")
      ? "Outbound traffic to a newly-registered domain may indicate C2; unconfirmed." : null,
  },
  {
    techniqueId: "T1486", name: "Data Encrypted for Impact", tactic: "Impact", confidence: "medium",
    match: (s, h) => (s.category.includes("ransomware") || has(h, "ransomware", "leak site", "extortion"))
      ? "A ransomware or leak-site reference is consistent with data-encrypted-for-impact activity." : null,
  },
  {
    techniqueId: "T1589", name: "Gather Victim Identity Information", tactic: "Reconnaissance", confidence: "low",
    match: (s, h) => (s.category.includes("dark_web") || s.category.includes("brand") || has(h, "exposure", "dark web"))
      ? "Exposure surfaced on external sources can feed adversary reconnaissance; tentative." : null,
  },
];

/**
 * Map a single source signal to ATT&CK techniques. Returns an empty array when
 * nothing clearly applies — restraint is part of the honesty guarantee.
 */
export function mapAttck(signal: AttckSignal): AttckMapping[] {
  const hay = `${signal.title} ${signal.category}`.toLowerCase();
  const out: AttckMapping[] = [];
  for (const t of CATALOGUE) {
    const rationale = t.match(signal, hay);
    if (rationale) {
      out.push({ techniqueId: t.techniqueId, name: t.name, tactic: t.tactic, rationale, confidence: t.confidence });
    }
  }
  return out;
}

/** The full catalogue, for reference/coverage views. */
export function attckCatalogue(): { techniqueId: string; name: string; tactic: string }[] {
  return CATALOGUE.map((t) => ({ techniqueId: t.techniqueId, name: t.name, tactic: t.tactic }));
}
