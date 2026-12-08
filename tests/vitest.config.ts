import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["integration/**/*.test.ts", "tenant-isolation/**/*.test.ts"],
    globalSetup: ["./setup/global-setup.ts"],
    setupFiles: ["./setup/per-file.ts"],
    // All suites share one database; run files sequentially.
    fileParallelism: false,
    testTimeout: 20_000,
    hookTimeout: 60_000,
  },
});
