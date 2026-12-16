import { loadDotenv, withAdmin, createOrganization } from "@offensor/data";
import { tenant, type Principal, type OrgId } from "@offensor/platform-core";
import { createScope, approveScope, createRun, executeRun } from "@offensor/engine";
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

/**
 * Create an active scope, then create + execute a safe run under it, returning
 * the scope id and the executed run summary. The run's target metadata triggers
 * the read-only safe modules so the run produces findings deterministically.
 */
export async function seedActiveRun(orgId: OrgId, target = "https://acme.example") {
  const scope = await createScope(ctx(orgId), {
    name: "Acme external web",
    domains: ["web_api"],
    targets: [{ identifier: target }],
  });
  await approveScope(ctx(orgId), scope.id, "usr_APPROVER000000000000001");
  const run = await createRun(ctx(orgId), {
    scopeId: scope.id,
    name: "Acme web assessment",
    domain: "web_api",
    target: {
      identifier: target,
      metadata: { responseHeaders: {}, tlsVersions: ["TLS1.2", "TLS1.0"], exposedPaths: ["/.git/config"] },
    },
  });
  const outcome = await executeRun(ctx(orgId), run.id);
  return { scopeId: scope.id, runId: run.id, summary: outcome.summary };
}
