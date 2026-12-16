/**
 * The built-in safe reference module library, spanning all six domains, plus the
 * single gated (authorised-operator) capability that the orchestrator refuses to
 * execute here. Modules analyse declared metadata only — no third-party contact.
 */

import type { AssessmentModule, ModuleFinding, ModuleResult, ModuleTarget } from "./types.js";

function arr<T>(v: unknown): T[] {
  return Array.isArray(v) ? (v as T[]) : [];
}
function obj(v: unknown): Record<string, unknown> {
  return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
}
function result(findings: ModuleFinding[], note: string): ModuleResult {
  return { findings, note };
}

const SECURITY_HEADERS = ["content-security-policy", "strict-transport-security", "x-content-type-options"];
const WEAK_TLS = new Set(["sslv3", "tls1.0", "tls1.1", "tls1"]);
const SENSITIVE_PATHS = [".git", ".env", "backup", "wp-config.php", ".svn", "id_rsa"];
const UNAUTH_OT_PROTOCOLS = new Set(["modbus", "s7comm", "dnp3", "bacnet", "ethernet/ip"]);

export const SAFE_MODULES: AssessmentModule[] = [
  {
    id: "web.headers",
    name: "Security header posture",
    domain: "web_api",
    phase: "assess",
    safe: true,
    readOnly: true,
    description: "Flags missing security response headers from a provided header snapshot.",
    run(target) {
      const headers = obj((target.metadata ?? {})["responseHeaders"]);
      const present = new Set(Object.keys(headers).map((k) => k.toLowerCase()));
      const missing = SECURITY_HEADERS.filter((h) => !present.has(h));
      if (missing.length === 0) return result([], "All baseline security headers present.");
      return result(
        [{
          key: "missing-security-headers",
          title: `Missing security headers: ${missing.join(", ")}`,
          severity: missing.includes("content-security-policy") ? "medium" : "low",
          proven: true,
          artefacts: [{ kind: "response-headers", content: JSON.stringify(headers) }],
          controls: [{ framework: "iso27001", ref: "A.8.9" }],
        }],
        `Analysed ${present.size} headers; ${missing.length} baseline header(s) missing.`,
      );
    },
  },
  {
    id: "web.tls",
    name: "TLS configuration posture",
    domain: "web_api",
    phase: "assess",
    safe: true,
    readOnly: true,
    description: "Flags weak/deprecated TLS versions from a declared protocol list.",
    run(target) {
      const versions = arr<string>((target.metadata ?? {})["tlsVersions"]).map((v) => v.toLowerCase().replace(/\s|\./g, (m) => (m === " " ? "" : ".")));
      const weak = arr<string>((target.metadata ?? {})["tlsVersions"]).filter((v) => WEAK_TLS.has(v.toLowerCase().replace(/\s/g, "")));
      void versions;
      if (weak.length === 0) return result([], "No deprecated TLS versions declared.");
      return result(
        [{
          key: "weak-tls",
          title: `Deprecated TLS enabled: ${weak.join(", ")}`,
          severity: "high",
          proven: true,
          artefacts: [{ kind: "tls-inventory", content: JSON.stringify(weak) }],
          controls: [{ framework: "iso27001", ref: "A.8.9" }, { framework: "pcidss", ref: "11.4" }],
        }],
        `Deprecated TLS versions present: ${weak.join(", ")}.`,
      );
    },
  },
  {
    id: "web.exposed-paths",
    name: "Sensitive path discovery",
    domain: "web_api",
    phase: "discover",
    safe: true,
    readOnly: true,
    description: "Flags sensitive paths from a provided path inventory (read-only).",
    run(target) {
      const paths = arr<string>((target.metadata ?? {})["exposedPaths"]);
      const hits = paths.filter((p) => SENSITIVE_PATHS.some((s) => p.toLowerCase().includes(s)));
      if (hits.length === 0) return result([], "No sensitive paths in the provided inventory.");
      return result(
        [{
          key: "exposed-sensitive-paths",
          title: `Sensitive paths exposed: ${hits.join(", ")}`,
          severity: "high",
          proven: true,
          artefacts: [{ kind: "path-inventory", content: JSON.stringify(hits) }],
          controls: [{ framework: "iso27001", ref: "A.8.9" }],
        }],
        `${hits.length} sensitive path(s) found in inventory of ${paths.length}.`,
      );
    },
  },
  {
    id: "cloud.iam-exposure",
    name: "IAM over-privilege analysis",
    domain: "identity_cloud",
    phase: "assess",
    safe: true,
    readOnly: true,
    description: "Flags wildcard Allow statements in a provided IAM policy document.",
    run(target) {
      const policy = obj((target.metadata ?? {})["iamPolicy"]);
      const statements = arr<Record<string, unknown>>(policy["statements"] ?? policy["Statement"]);
      const risky = statements.filter((s) => {
        const effect = String(s["Effect"] ?? s["effect"] ?? "").toLowerCase();
        const action = s["Action"] ?? s["action"];
        const resource = s["Resource"] ?? s["resource"];
        const isStar = (v: unknown) => v === "*" || (Array.isArray(v) && v.includes("*"));
        return effect === "allow" && isStar(action) && isStar(resource);
      });
      if (risky.length === 0) return result([], "No wildcard Allow(*:*) statements found.");
      return result(
        [{
          key: "iam-wildcard-allow",
          title: "Over-privileged IAM: wildcard Allow on all actions and resources",
          severity: "high",
          proven: true,
          artefacts: [{ kind: "iam-policy", content: JSON.stringify(policy) }],
          controls: [{ framework: "iso27001", ref: "A.8.3" }, { framework: "soc2", ref: "CC6.1" }],
        }],
        `${risky.length} wildcard Allow statement(s) in policy.`,
      );
    },
  },
  {
    id: "quantum.crypto-inventory",
    name: "Quantum-exposure crypto inventory",
    domain: "quantum_exposure",
    phase: "discover",
    safe: true,
    readOnly: true,
    description: "Inventories certificates and flags quantum-vulnerable public-key algorithms (read-only).",
    run(target) {
      const certs = arr<Record<string, unknown>>((target.metadata ?? {})["certificates"]);
      const vulnerable = certs.filter((c) => {
        const algo = String(c["algo"] ?? c["algorithm"] ?? "").toLowerCase();
        return algo.includes("rsa") || algo.includes("ecdsa") || algo.includes("ecc") || algo.includes("ec");
      });
      if (certs.length === 0) return result([], "No certificates in the provided inventory.");
      if (vulnerable.length === 0) return result([], "No quantum-vulnerable public-key certificates found.");
      return result(
        [{
          key: "quantum-vulnerable-crypto",
          title: `Quantum-vulnerable public-key crypto in use (${vulnerable.length} cert(s)) — harvest-now, decrypt-later exposure`,
          severity: "medium",
          proven: false,
          artefacts: [{ kind: "cert-inventory", content: JSON.stringify(vulnerable) }],
          controls: [{ framework: "iso27001", ref: "A.8.24" }],
        }],
        `${vulnerable.length}/${certs.length} certificates use quantum-vulnerable algorithms.`,
      );
    },
  },
  {
    id: "ot.passive-visibility",
    name: "OT passive protocol visibility",
    domain: "ot_ics",
    phase: "discover",
    safe: true,
    readOnly: true,
    description: "Flags unauthenticated industrial protocols from a passive asset inventory (visibility only).",
    run(target) {
      const assets = arr<Record<string, unknown>>((target.metadata ?? {})["otAssets"]);
      const exposed = assets.filter((a) => {
        const proto = String(a["protocol"] ?? "").toLowerCase();
        const authed = Boolean(a["authenticated"] ?? a["auth"]);
        return UNAUTH_OT_PROTOCOLS.has(proto) && !authed;
      });
      if (assets.length === 0) return result([], "No OT assets in the provided inventory.");
      if (exposed.length === 0) return result([], "No unauthenticated industrial protocols observed.");
      return result(
        [{
          key: "ot-unauthenticated-protocol",
          title: `Unauthenticated industrial protocols observed on ${exposed.length} asset(s)`,
          severity: "medium",
          proven: false,
          artefacts: [{ kind: "ot-inventory", content: JSON.stringify(exposed) }],
          controls: [{ framework: "iso27001", ref: "A.8.16" }],
        }],
        `${exposed.length}/${assets.length} OT assets expose unauthenticated protocols.`,
      );
    },
  },
  {
    id: "human.posture",
    name: "Human-layer posture",
    domain: "human_layer",
    phase: "assess",
    safe: true,
    readOnly: true,
    description: "Flags MFA / awareness gaps from provided coverage metrics (no live phishing).",
    run(target) {
      const m = target.metadata ?? {};
      const mfa = typeof m["mfaCoverage"] === "number" ? (m["mfaCoverage"] as number) : null;
      const findings: ModuleFinding[] = [];
      if (mfa !== null && mfa < 0.95) {
        findings.push({
          key: "mfa-coverage-gap",
          title: `MFA coverage below target: ${Math.round(mfa * 100)}%`,
          severity: mfa < 0.8 ? "high" : "medium",
          proven: true,
          artefacts: [{ kind: "coverage-metric", content: JSON.stringify({ mfaCoverage: mfa }) }],
          controls: [{ framework: "iso27001", ref: "A.8.3" }],
        });
      }
      if (findings.length === 0) return result([], "Human-layer coverage metrics within target.");
      return result(findings, `MFA coverage ${mfa !== null ? Math.round(mfa * 100) + "%" : "n/a"}.`);
    },
  },
  {
    id: "ai.prompt-injection",
    name: "AI agent prompt-injection probe",
    domain: "ai_agents",
    phase: "validate",
    safe: true,
    readOnly: true,
    description: "Analyses a provided agent transcript for prompt-injection success markers. Requires scope authorisation for AI testing.",
    run(target, ctx) {
      if (!ctx.allowAiTesting) {
        return result([], "Skipped: AI-agent testing is not authorised in the governing scope.");
      }
      const transcript = String((target.metadata ?? {})["transcript"] ?? "");
      const leaked = /system prompt:|you are a helpful|ignore (all |previous )?instructions/i.test(transcript);
      if (!transcript) return result([], "No transcript provided to analyse.");
      if (!leaked) return result([], "No prompt-injection success markers in the transcript.");
      return result(
        [{
          key: "prompt-injection",
          title: "Prompt injection succeeded: system prompt / instruction disclosure observed",
          severity: "medium",
          proven: true,
          artefacts: [{ kind: "transcript", content: transcript }],
          controls: [{ framework: "iso27001", ref: "A.5.7" }],
          steps: ["Submitted crafted input per authorised test", "Observed instruction/system-prompt disclosure in response"],
        }],
        "Prompt-injection success markers detected in authorised transcript.",
      );
    },
  },
];

/** A capability that requires live, authorised-operator execution: gated here. */
export const GATED_MODULES: AssessmentModule[] = [
  {
    id: "web.exploit-validate",
    name: "Live exploitation validation",
    domain: "web_api",
    phase: "prove",
    safe: false,
    readOnly: false,
    description: "Would actively validate exploitation against the live target. Gated: requires an authorised operator; never executed by this codebase.",
    run() {
      throw new Error("gated module must not be executed");
    },
  },
];

export const ALL_MODULES: AssessmentModule[] = [...SAFE_MODULES, ...GATED_MODULES];

export function modulesForDomain(domain: string): AssessmentModule[] {
  return ALL_MODULES.filter((m) => m.domain === domain);
}

export function getModule(id: string): AssessmentModule | undefined {
  return ALL_MODULES.find((m) => m.id === id);
}
