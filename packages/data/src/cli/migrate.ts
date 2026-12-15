/**
 * CLI: apply pending migrations to the main (or test) database.
 *   node dist/cli/migrate.js            # main DB
 *   OFFENSOR_USE_TEST_DB=true node ...  # test DB
 */

import { runMigrations } from "../migrate.js";
import { closeAllPools } from "../pool.js";
import { isTestEnv } from "../config.js";

async function main(): Promise<void> {
  const useTestDb = isTestEnv();
  const result = await runMigrations({ useTestDb });
  // eslint-disable-next-line no-console
  console.log(
    `[migrate] db=${useTestDb ? "test" : "main"} applied=${result.applied.length} ` +
      `skipped=${result.skipped.length}` +
      (result.applied.length ? `\n  + ${result.applied.join("\n  + ")}` : ""),
  );
}

main()
  .catch((e) => {
    // eslint-disable-next-line no-console
    console.error("[migrate] failed:", e);
    process.exitCode = 1;
  })
  .finally(() => {
    void closeAllPools();
  });
