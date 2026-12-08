import { execSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { loadTestEnv } from "./env";

/** Applies all migrations to the test database once per run. */
export default function setup(): void {
  loadTestEnv();
  const dbPackage = fileURLToPath(new URL("../../packages/db", import.meta.url));
  execSync("pnpm exec prisma migrate deploy", { cwd: dbPackage, stdio: "inherit", env: process.env });
}
