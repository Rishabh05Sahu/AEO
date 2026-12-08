import { createBrand, deleteBrand, getBrand, listBrands, updateBrand } from "@acknowleg/domain/brands";
import { resetDatabase } from "@acknowleg/db/testing";
import { beforeEach, describe, expect, it } from "vitest";
import { createTenant, type TenantFixture } from "../setup/fixtures";

let a: TenantFixture;
let b: TenantFixture;

beforeEach(async () => {
  await resetDatabase();
  a = await createTenant("Alpha");
  b = await createTenant("Beta");
});

describe("brand lifecycle", () => {
  it("creates, lists, updates and deletes a brand with a normalized domain", async () => {
    const brand = await createBrand(a.ctx, { name: "Acme", domain: "https://www.Acme.com/pricing" });
    expect(brand.domain).toBe("acme.com");
    expect(await listBrands(a.ctx)).toHaveLength(1);

    const updated = await updateBrand(a.ctx, brand.id, { description: "Analytics for growth teams" });
    expect(updated.description).toBe("Analytics for growth teams");

    await deleteBrand(a.ctx, brand.id);
    expect(await listBrands(a.ctx)).toHaveLength(0);
  });

  it("rejects duplicate domains within an organization but allows them across organizations", async () => {
    await createBrand(a.ctx, { name: "Acme", domain: "acme.com" });
    await expect(createBrand(a.ctx, { name: "Acme 2", domain: "www.acme.com" })).rejects.toMatchObject({
      code: "CONFLICT",
    });
    await expect(createBrand(b.ctx, { name: "Acme", domain: "acme.com" })).resolves.toBeDefined();
  });

  it("rejects invalid domains", async () => {
    await expect(createBrand(a.ctx, { name: "Acme", domain: "localhost" })).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });
  });
});

describe("brand authorization", () => {
  it("lets viewers read but not write", async () => {
    const viewer = { ...a.ctx, role: "viewer" as const };
    await expect(listBrands(viewer)).resolves.toEqual([]);
    await expect(createBrand(viewer, { name: "Acme", domain: "acme.com" })).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
  });

  it("treats another organization's brand id as not found for every operation", async () => {
    const foreign = await createBrand(b.ctx, { name: "Beta", domain: "beta.com" });
    const expectNotFound = { code: "NOT_FOUND" };
    await expect(getBrand(a.ctx, foreign.id)).rejects.toMatchObject(expectNotFound);
    await expect(updateBrand(a.ctx, foreign.id, { name: "hijacked" })).rejects.toMatchObject(expectNotFound);
    await expect(deleteBrand(a.ctx, foreign.id)).rejects.toMatchObject(expectNotFound);
    expect((await getBrand(b.ctx, foreign.id)).name).toBe("Beta");
  });

  it("treats malformed ids as not found", async () => {
    await expect(getBrand(a.ctx, "../../etc")).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});
