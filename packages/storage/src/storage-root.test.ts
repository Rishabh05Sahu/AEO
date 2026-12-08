import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { findWorkspaceRoot, resolveStorageRoot } from "./storage-root";

const repoRoot = resolve(import.meta.dirname, "../../..");

describe("resolveStorageRoot", () => {
  it("resolves relative directories against the monorepo root, whatever the working directory", () => {
    expect(findWorkspaceRoot(join(repoRoot, "apps", "web"))).toBe(repoRoot);
    expect(resolveStorageRoot(".storage", join(repoRoot, "apps", "web"))).toBe(join(repoRoot, ".storage"));
    expect(resolveStorageRoot(".storage", join(repoRoot, "apps", "workers"))).toBe(join(repoRoot, ".storage"));
  });

  it("keeps absolute directories", () => {
    const absolute = resolve("/tmp/agp-storage");
    expect(resolveStorageRoot(absolute, join(repoRoot, "apps", "web"))).toBe(absolute);
  });
});
