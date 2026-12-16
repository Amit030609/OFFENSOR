import { defineConfig } from "vitest/config";

// Console smoke tests render pure presentational components to static markup
// (no DOM needed) and exercise the pure formatting + session helpers.
export default defineConfig({
  esbuild: { jsx: "automatic" },
  test: {
    environment: "node",
    include: ["src/**/*.test.{ts,tsx}"],
  },
});
