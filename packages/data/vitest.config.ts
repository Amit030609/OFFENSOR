import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    globalSetup: ["./test/global-setup.ts"],
    // Tests share one Postgres database; run files serially to avoid one file's
    // truncation racing another's inserts.
    fileParallelism: false,
    sequence: { concurrent: false },
    hookTimeout: 20_000,
    testTimeout: 20_000,
  },
});
