/**
 * Shared test setup: load env + KMS key in each worker, plus tenant bootstrap.
 * Imported first by every proof test file (worker env is not inherited from
 * globalSetup, so we repeat the fallback here).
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

export function analyst(id = "usr_TESTANALYST0000000000001"): Principal {
  return { kind: "user", id, label: "analyst@example.com" };
}
