import { runMigrations, closeAllPools, loadDotenv } from "@offensor/data";

export default async function setup(): Promise<void> {
  process.env.OFFENSOR_USE_TEST_DB = "true";
  loadDotenv();
  if (!process.env.OFFENSOR_KMS_MASTER_KEY) {
    process.env.OFFENSOR_KMS_MASTER_KEY = Buffer.alloc(32, 7).toString("base64");
    process.env.OFFENSOR_KMS_MASTER_KEY_ID = "mk-test";
  }
  await runMigrations({ useTestDb: true });
  await closeAllPools();
}
