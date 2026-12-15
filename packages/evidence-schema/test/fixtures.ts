import { sha256Hex } from "../src/hash.js";
import { merkleRoot } from "../src/hash.js";
import type { UnsignedEvidenceRecord } from "../src/types.js";

/** A realistic unsigned record with two evidence artefacts and a computed root. */
export function sampleUnsigned(): UnsignedEvidenceRecord {
  const evidence = [
    { kind: "request", sha256: sha256Hex("GET /admin HTTP/1.1\r\n\r\n") },
    { kind: "response", sha256: sha256Hex("HTTP/1.1 200 OK\r\n\r\n{admin:true}") },
  ];
  return {
    schema: "offensor.evidence/v1",
    id: "finding-001",
    asset: "acme-web-prod",
    finding: "Unauthenticated access to /admin returns privileged data",
    technique: { framework: "MITRE ATT&CK", id: "T1190" },
    severity: "high",
    status: "open",
    proven: true,
    steps: [
      { n: 1, action: "Request /admin with no session cookie" },
      { n: 2, action: "Observe 200 response containing admin-only fields" },
    ],
    evidence,
    merkle_root: merkleRoot(evidence),
    controls: [{ framework: "ISO 27001", ref: "A.8.3" }],
    retest: { passed: false, rounds: 0 },
    issued: "run-2026-ab12cd",
  };
}
