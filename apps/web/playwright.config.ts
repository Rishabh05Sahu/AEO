import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { defineConfig, devices } from "@playwright/test";

/**
 * End-to-end tests run against a PRODUCTION build (`next build` + `next start`), never the dev
 * server: dev-mode hot reload reacts to unrelated file writes and reloads pages mid-test.
 * Port 3101 keeps it separate from a developer's `pnpm dev` on 3100.
 */
const PORT = 3101;
const BASE_URL = `http://localhost:${PORT}`;
/** Emails the app sends during the run land here as JSON files (no SMTP in tests). */
export const EMAIL_OUTBOX = join(tmpdir(), "agp-e2e-outbox");

// `next start` does not read the monorepo .env; pass it through the web server environment.
const rootEnv = new URL("../../.env", import.meta.url);
if (!process.env.CI && existsSync(rootEnv)) process.loadEnvFile(rootEnv);

export default defineConfig({
  testDir: "./e2e",
  outputDir: process.env.PLAYWRIGHT_OUTPUT_DIR ?? join(tmpdir(), "agp-playwright"),
  fullyParallel: true,
  workers: 2,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? "github" : "list",
  timeout: 60_000,
  expect: { timeout: 15_000 },
  use: { baseURL: BASE_URL, trace: "retain-on-failure" },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    // CI builds in an earlier step; locally the suite builds first so it never tests stale code.
    command: `${process.env.CI ? "" : "pnpm build && "}pnpm exec next start --port ${PORT}`,
    env: { AUTH_RATE_LIMIT: "off", APP_URL: BASE_URL, EMAIL_OUTBOX_DIR: EMAIL_OUTBOX, SMTP_URL: "" },
    url: `${BASE_URL}/api/health`,
    reuseExistingServer: false,
    timeout: 300_000,
  },
});
