import { existsSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { DOCUMENTED_PATHS, openApiDocument } from "./openapi";
import { consume } from "./rate-limits";

const appDir = join(__dirname, "..", "..", "app");
const routeFile = (path: string) => join(appDir, path.replace(/\{(\w+)\}/g, "[$1]"), "route.ts");

function routeDirs(dir: string, prefix = ""): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    if (!statSync(full).isDirectory()) return name === "route.ts" ? [prefix] : [];
    return routeDirs(full, `${prefix}/${name}`);
  });
}

describe("OpenAPI contract", () => {
  it("documents only routes that exist, each with an operation and API-key security", () => {
    const doc = openApiDocument("https://app.example");
    for (const path of DOCUMENTED_PATHS) {
      expect(existsSync(routeFile(path)), path).toBe(true);
      const item = doc.paths[path] as Record<string, { security?: unknown }>;
      const ops = Object.entries(item).filter(([k]) => ["get", "post", "patch", "delete"].includes(k));
      expect(ops.length, path).toBeGreaterThan(0);
      for (const [, operation] of ops) expect(operation.security).toEqual([{ apiKey: [] }]);
    }
    expect(() => JSON.stringify(doc)).not.toThrow();
  });

  it("documents every org-scoped v1 route", () => {
    const routes = routeDirs(join(appDir, "api", "v1", "orgs")).map(
      (p) => `/api/v1/orgs${p.replace(/\[(\w+)\]/g, "{$1}")}`,
    );
    expect(routes.sort()).toEqual([...DOCUMENTED_PATHS].sort());
  });
});

describe("API rate limits", () => {
  it("allows the class limit per minute, then refuses with the reset time", () => {
    const now = 1_000_000;
    for (let i = 0; i < 10; i++) consume("test-caller", "trigger", now);
    expect(() => consume("test-caller", "trigger", now + 1000)).toThrow(
      expect.objectContaining({ code: "RATE_LIMITED" }),
    );
    expect(consume("test-caller", "trigger", now + 60_000)).toMatchObject({ limit: 10, remaining: 9 });
    expect(consume("other-caller", "trigger", now)).toMatchObject({ remaining: 9 });
  });
});
