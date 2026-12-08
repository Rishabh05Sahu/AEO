import { existsSync } from "node:fs";
import { dirname, isAbsolute, join, resolve } from "node:path";

/** Nearest ancestor of `start` holding pnpm-workspace.yaml (the monorepo root), or null. */
export function findWorkspaceRoot(start: string): string | null {
  let dir = resolve(start);
  for (;;) {
    if (existsSync(join(dir, "pnpm-workspace.yaml"))) return dir;
    const parent = dirname(dir);
    if (parent === dir) return null;
    dir = parent;
  }
}

/**
 * Absolute storage directory. A relative STORAGE_LOCAL_DIR is resolved against the monorepo root,
 * not the working directory: the web app (apps/web) and the workers (apps/workers) run in
 * different directories but must share one store (e.g. uploads written by web, read by workers).
 */
export function resolveStorageRoot(configured: string, cwd = process.cwd()): string {
  if (isAbsolute(configured)) return configured;
  return resolve(findWorkspaceRoot(cwd) ?? cwd, configured);
}
