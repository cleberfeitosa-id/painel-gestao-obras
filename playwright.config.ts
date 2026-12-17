import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./tests/unit",
  testMatch: "**/*.spec.ts",
  // O Node carrega este ESM nativo sem converter import.meta para CommonJS.
  build: { external: ["**/scripts/registro-sprint.mjs"] },
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: 0,
  reporter: "line",
  outputDir: "test-results/unit",
  use: {
    ...devices["Desktop Chrome"],
    trace: "retain-on-failure",
  },
});
