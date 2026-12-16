import { loadDotenv, withAdmin, createOrganization } from "@offensor/data";
import { tenant, type Principal, type OrgId } from "@offensor/platform-core";
import { ingestEvidence } from "@offensor/proof";
import { createScope, approveScope } from "@offensor/engine";
import type { UnsignedEvidenceRecord, Severity, FindingStatus } from "@offensor/evidence-schema";
loadDotenv();
if (!process.env.OFFENSOR_KMS_MASTER_KEY) {
  process.env.OFFENSOR_KMS_MASTER_KEY = Buffer.alloc(32, 7).toString("base64");
  process.env.OFFENSOR_KMS_MASTER_KEY_ID = "mk-test";
}
export { tenant };
export type { Principal };
export async function resetDb(): Promise<void> {
  await withAdmin((db) => db.query("TRUNCATE organizations RESTART IDENTITY CASCADE"));
}
export async function makeOrg(name: string, slug: string) {
  return createOrganization({ name, slug });
}
export function analyst(id = "usr_TESTANALYST0000000000001"): Principal {
  return { kind: "user", id, label: "analyst@example.com" };
}
export function ctx(orgId: OrgId) {
  return { ...tenant(orgId), principal: analyst() };
}

export function rec(
  id: string,
  severity: Severity,
  status: FindingStatus,
  proven: boolean,
  controls?: { framework: string; ref: string }[],
): UnsignedEvidenceRecord {
  return {
    schema: "offensor.evidence/v1",
    id,
    asset: "https://acme.example",
    finding: `Finding ${id}`,
    severity,
    status,
    proven,
    ...(controls ? { controls } : {}),
    evidence: [{ kind: "note", sha256: "a".repeat(64) }],
  };
}

export async function seedFinding(
  orgId: OrgId,
  id: string,
  severity: Severity,
  status: FindingStatus,
  proven: boolean,
  controls?: { framework: string; ref: string }[],
) {
  return ingestEvidence(ctx(orgId), { source: "manual", record: rec(id, severity, status, proven, controls) });
}

/** Create an active (approved) authorization scope for the tenant. */
export async function seedActiveScope(orgId: OrgId, name = "Acme external web") {
  const scope = await createScope(ctx(orgId), {
    name,
    domains: ["web_api"],
    targets: [{ identifier: "acme.example" }],
    allowAiTesting: false,
  });
  return approveScope(ctx(orgId), scope.id, "usr_APPROVER000000000000001");
}
