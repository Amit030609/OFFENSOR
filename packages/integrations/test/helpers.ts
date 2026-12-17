import { loadDotenv, withAdmin, createOrganization } from "@offensor/data";
import { tenant, type Principal, type OrgId } from "@offensor/platform-core";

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
export function principal(id = "usr_TESTINTPRINCIPAL00000000001"): Principal {
  return { kind: "user", id, label: "integrations@example.com" };
}
export function ctx(orgId: OrgId) {
  return { ...tenant(orgId), principal: principal() };
}
