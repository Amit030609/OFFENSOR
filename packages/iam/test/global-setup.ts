/**
 * Apply all platform migrations (from @offensor/data) to the test database once
 * before the IAM test run.
 */

import { runMigrations, closeAllPools } from "@offensor/data";

export default async function setup(): Promise<void> {
  process.env.OFFENSOR_USE_TEST_DB = "true";
  const result = await runMigrations({ useTestDb: true });
  // eslint-disable-next-line no-console
  console.log(`[iam-test] migrations applied=${result.applied.length} skipped=${result.skipped.length}`);
  await closeAllPools();
}
