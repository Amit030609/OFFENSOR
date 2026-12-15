/**
 * Runs once before the whole test run: apply migrations to the test database.
 * Uses the owner role. Pools opened here are closed here; test workers open
 * their own.
 */

import { runMigrations } from "../src/migrate.js";
import { closeAllPools } from "../src/pool.js";

export default async function setup(): Promise<void> {
  process.env.OFFENSOR_USE_TEST_DB = "true";
  const result = await runMigrations({ useTestDb: true });
  // eslint-disable-next-line no-console
  console.log(`[test] migrations applied=${result.applied.length} skipped=${result.skipped.length}`);
  await closeAllPools();
}
