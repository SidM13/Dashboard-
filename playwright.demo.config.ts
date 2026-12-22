import { defineConfig } from "@playwright/test";

/** Checks the public demo. Set DEMO_URL to check a published copy instead of the one just built in out/. */
const live = process.env.DEMO_URL;
export default defineConfig({
  testDir: "tests/demo", outputDir: "test-results/demo", fullyParallel: true, workers: 5, timeout: 40_000, expect: { timeout: 8_000 },
  use: { channel: "chrome", viewport: { width: 1440, height: 950 }, baseURL: live ?? "http://localhost:3050/Dashboard-/" },
  webServer: live ? undefined : { command: "npx tsx scripts/serve.mts out 3050 /Dashboard-", url: "http://localhost:3050/Dashboard-/login/", reuseExistingServer: false },
});
