import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

/** Loads the root .env and points the runtime client at the TEST database. */
export function loadTestEnv(): void {
  // Must run before .env is loaded (loadEnvFile never overrides existing variables).
  process.env.LOG_LEVEL = process.env.TEST_LOG_LEVEL ?? "silent";
  const rootEnv = new URL("../../.env", import.meta.url);
  if (existsSync(rootEnv)) process.loadEnvFile(rootEnv);
  const { TEST_DATABASE_URL, TEST_DATABASE_APP_URL } = process.env;
  if (!TEST_DATABASE_URL || !TEST_DATABASE_APP_URL) {
    throw new Error("TEST_DATABASE_URL and TEST_DATABASE_APP_URL must be set (see .env.example)");
  }
  process.env.DATABASE_URL = TEST_DATABASE_URL;
  process.env.DATABASE_APP_URL = TEST_DATABASE_APP_URL;
  process.env.STORAGE_LOCAL_DIR = join(tmpdir(), "agp-test-storage");
  // Tests never reach real answer engines; adapters are injected explicitly.
  delete process.env.OPENAI_API_KEY;
  delete process.env.GOOGLE_API_KEY;
}
