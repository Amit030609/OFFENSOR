import { runMigrations, closeAllPools } from "@offensor/data";

export default async function setup(): Promise<void> {
  process.env.OFFENSOR_USE_TEST_DB = "true";
  await runMigrations({ useTestDb: true });
  await closeAllPools();
}
