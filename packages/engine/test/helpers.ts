/**
 * Shared test setup for the Engine: load env + a KMS fallback key in each worker
 * (worker env is not inherited from globalSetup), plus tenant bootstrap.
 */

import { loadDotenv, withAdmin, createOrganization } from "@offensor/data";
import { tenant, type Principal } from "@offensor/platform-core";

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

export function operator(id = "usr_TESTOPERATOR00000000000001"): Principal {
  return { kind: "user", id, label: "operator@example.com" };
}
