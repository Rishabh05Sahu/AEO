import { conflict, isUuid, notFound } from "@acknowleg/core";
import { isUniqueViolation, withTenant, type Brand, type Tx } from "@acknowleg/db";
import { assertPermission, type TenantContext } from "@acknowleg/tenancy";
import { recordAudit } from "../audit";
import { parseInput } from "../shared/parse-input";
import { createBrandSchema, updateBrandSchema } from "./brand.schema";
import { deleteBrandById, findBrand, findBrands, insertBrand, updateBrandById } from "./brand.repository";

const DUPLICATE_DOMAIN = "A brand with this domain already exists in this organization";

export async function listBrands(ctx: TenantContext) {
  assertPermission(ctx, "brand:read");
  return withTenant(ctx.organizationId, (tx) => findBrands(tx, ctx.organizationId));
}

export async function getBrand(ctx: TenantContext, brandId: string) {
  assertPermission(ctx, "brand:read");
  return withTenant(ctx.organizationId, (tx) => requireBrand(tx, ctx, brandId));
}

export async function createBrand(ctx: TenantContext, input: unknown) {
  assertPermission(ctx, "brand:write");
  const data = parseInput(createBrandSchema, input);
  return mapDuplicateDomain(() =>
    withTenant(ctx.organizationId, async (tx) => {
      const brand = await insertBrand(tx, { ...data, organizationId: ctx.organizationId });
      await recordAudit(tx, ctx, { action: "brand.created", targetType: "brand", targetId: brand.id });
      return brand;
    }),
  );
}

export async function updateBrand(ctx: TenantContext, brandId: string, input: unknown) {
  assertPermission(ctx, "brand:write");
  const data = parseInput(updateBrandSchema, input);
  return mapDuplicateDomain(() =>
    withTenant(ctx.organizationId, async (tx) => {
      await requireBrand(tx, ctx, brandId);
      const brand = await updateBrandById(tx, brandId, data);
      await recordAudit(tx, ctx, { action: "brand.updated", targetType: "brand", targetId: brandId });
      return brand;
    }),
  );
}

export async function deleteBrand(ctx: TenantContext, brandId: string) {
  assertPermission(ctx, "brand:write");
  await withTenant(ctx.organizationId, async (tx) => {
    await requireBrand(tx, ctx, brandId);
    await deleteBrandById(tx, brandId);
    await recordAudit(tx, ctx, { action: "brand.deleted", targetType: "brand", targetId: brandId });
  });
}

/** Loads a brand inside an existing tenant transaction; foreign or malformed ids are NOT_FOUND. */
export async function requireBrand(tx: Tx, ctx: TenantContext, brandId: string): Promise<Brand> {
  const brand = isUuid(brandId) ? await findBrand(tx, ctx.organizationId, brandId) : null;
  if (!brand) throw notFound("Brand");
  return brand;
}

async function mapDuplicateDomain<T>(operation: () => Promise<T>): Promise<T> {
  try {
    return await operation();
  } catch (error) {
    if (isUniqueViolation(error)) throw conflict(DUPLICATE_DOMAIN);
    throw error;
  }
}
