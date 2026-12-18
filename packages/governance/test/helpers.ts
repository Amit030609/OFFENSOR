import { loadDotenv, withAdmin, withTenant, createOrganization } from "@offensor/data";
import { tenant, type Principal, type OrgId } from "@offensor/platform-core";

loadDotenv();
process.env.OFFENSOR_USE_TEST_DB = "true";
if (!process.env.OFFENSOR_KMS_MASTER_KEY) {
  process.env.OFFENSOR_KMS_MASTER_KEY = Buffer.alloc(32, 7).toString("base64");
  process.env.OFFENSOR_KMS_MASTER_KEY_ID = "mk-test";
}

export { tenant, withAdmin, withTenant };
export type { Principal, OrgId };

export async function resetDb(): Promise<void> {
  await withAdmin((db) => db.query("TRUNCATE organizations RESTART IDENTITY CASCADE"));
}

export async function makeOrg(name: string, slug: string) {
  return createOrganization({ name, slug });
}

export function principal(id = "usr_TESTGOVPRINCIPAL00000000001"): Principal {
  return { kind: "user", id, label: "governance@example.com" };
}

export function ctx(orgId: OrgId) {
  return { ...tenant(orgId), principal: principal() };
}

/**
 * Seed a row directly as owner with the tenant GUC + erasure_mode open, so we
 * can plant rows in append-only / FORCE-RLS tables for erasure tests without
 * going through every product's domain layer.
 */
export async function seedRow(
  orgId: OrgId,
  sql: string,
  params: readonly unknown[],
): Promise<void> {
  await withAdmin(async (db) => {
    await db.query("SELECT set_config('app.current_org', $1, true)", [orgId]);
    await db.query(sql, params);
  });
}
