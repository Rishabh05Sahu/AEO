import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { tenantKey } from "./driver";
import { LocalStorageDriver } from "./local-driver";

const ORG = "0190f5e4-0000-7000-8000-000000000001";
let dir: string;

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "agp-storage-"));
});
afterEach(() => rm(dir, { recursive: true, force: true }));

describe("tenantKey", () => {
  it("namespaces keys by organization", () => {
    expect(tenantKey(ORG, "robots", "file.txt")).toBe(`orgs/${ORG}/robots/file.txt`);
  });

  it.each(["..", "a/b", "", String.raw`x\y`, "x y"])("rejects unsafe segment %j", (segment) => {
    expect(() => tenantKey(ORG, segment)).toThrow(/Invalid storage key/);
  });
});

describe("LocalStorageDriver", () => {
  it("stores, reads and deletes objects", async () => {
    const storage = new LocalStorageDriver(dir);
    const key = tenantKey(ORG, "a.txt");
    await storage.put(key, "hello", "text/plain");
    expect(new TextDecoder().decode((await storage.get(key)) ?? new Uint8Array())).toBe("hello");
    await storage.delete(key);
    expect(await storage.get(key)).toBeNull();
  });

  it("refuses keys that escape the root", async () => {
    const storage = new LocalStorageDriver(dir);
    await expect(storage.put("../outside.txt", "x", "text/plain")).rejects.toThrow(/escapes/);
  });
});
