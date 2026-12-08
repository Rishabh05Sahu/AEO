import { describe, expect, it } from "vitest";
import { assertPermission, can, type TenantContext } from "./context";
import { PERMISSIONS, roleHasPermission } from "./permissions";

const ctx = (role: TenantContext["role"]): TenantContext => ({
  organizationId: "00000000-0000-7000-8000-000000000001",
  organizationSlug: "acme",
  organizationName: "Acme",
  userId: "00000000-0000-7000-8000-000000000002",
  role,
});

describe("role permissions", () => {
  it("grants owners every permission", () => {
    for (const permission of PERMISSIONS) expect(roleHasPermission("owner", permission)).toBe(true);
  });

  it("reserves organization deletion for owners", () => {
    expect(roleHasPermission("admin", "org:delete")).toBe(false);
    expect(roleHasPermission("member", "org:delete")).toBe(false);
    expect(roleHasPermission("admin", "org:export")).toBe(false);
  });

  it("lets members write brands but not manage members", () => {
    expect(can(ctx("member"), "brand:write")).toBe(true);
    expect(can(ctx("member"), "member:manage")).toBe(false);
  });

  it("keeps viewers read-only", () => {
    const viewer = ctx("viewer");
    expect(can(viewer, "brand:read")).toBe(true);
    expect(can(viewer, "brand:write")).toBe(false);
    expect(() => assertPermission(viewer, "brand:write")).toThrow(/permission/);
  });
});

describe("API key scopes", () => {
  it("allow only what both the creator's role and the key's scopes allow", () => {
    const key = { ...ctx("admin"), scopes: new Set(["brand:read", "visibility:read"] as const) };
    expect(can(key, "visibility:read")).toBe(true);
    expect(can(key, "prompt:write")).toBe(false); // role allows it, scope does not
    expect(() => assertPermission(key, "member:manage")).toThrow();
    const viewerKey = { ...ctx("viewer"), scopes: new Set(["prompt:write"] as const) };
    expect(can(viewerKey, "prompt:write")).toBe(false); // scope allows it, role does not
  });
});
