import { existsSync } from "node:fs";
import { defineConfig } from "prisma/config";

const rootEnv = new URL("../../.env", import.meta.url);
if (existsSync(rootEnv)) process.loadEnvFile(rootEnv);

// Migrations always run as the owner role. The runtime uses DATABASE_APP_URL (see ADR 0005).
export default defineConfig({
  schema: "prisma/schema",
  migrations: { path: "prisma/migrations" },
  datasource: { url: process.env.DATABASE_URL ?? "" },
});
