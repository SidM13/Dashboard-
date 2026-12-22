import { defineConfig } from "@playwright/test";
import { BUILT_API, STAND_IN, standInEnv } from "./tests/support/stand-in-env";

const { publicKey, backend } = standInEnv(), workers = 6;
/** Every test runs twice: through the backend for this computer, and through the finished Apps Script file behind the kind of redirect Google uses. */
const BACKENDS = [{ name: "local", program: "backend/local/server.mts" }, { name: "apps-script", program: "tests/support/stand-in-apps-script.ts" }];
/** Each worker has its own site, backend and spreadsheet in the stand-in. Nothing here can reach Google. */
export default defineConfig<{ first: number }>({
  testDir: "tests/e2e", outputDir: "test-results", fullyParallel: true, workers, timeout: 40_000, expect: { timeout: 8_000 },
  use: { channel: "chrome", viewport: { width: 1440, height: 950 }, acceptDownloads: true },
  projects: BACKENDS.map(({ name }, b) => ({ name, use: { first: b * 10 } })),
  webServer: [
    { command: "npx tsx tests/support/stand-in-google.ts", url: `${STAND_IN}/health`, reuseExistingServer: false, env: { STAND_IN_PUBLIC_KEY: publicKey } },
    ...BACKENDS.flatMap(({ program }, b) => Array.from({ length: workers }, (_, w) => b * 10 + w).flatMap((i) => [
      { command: `npx tsx ${program}`, url: `http://127.0.0.1:${8701 + i}/`, reuseExistingServer: false, env: backend(3100 + i, 8701 + i, `test-spreadsheet-${i}`) },
      { command: `npx tsx scripts/serve.mts .next-test ${3100 + i} /Dashboard- ${BUILT_API} http://127.0.0.1:${8701 + i}`, url: `http://localhost:${3100 + i}/Dashboard-/login/`, reuseExistingServer: false },
    ])),
  ],
});
