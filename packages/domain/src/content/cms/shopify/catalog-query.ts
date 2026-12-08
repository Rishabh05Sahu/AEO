import { withTenant } from "@acknowleg/db";
import { assertPermission, type TenantContext } from "@acknowleg/tenancy";
import { requireBrand } from "../../../brands/brand.service";

/** The brand's imported products (first 50 by title) and totals per store. */
export async function listCatalog(ctx: TenantContext, brandId: string) {
  assertPermission(ctx, "brand:read");
  return withTenant(ctx.organizationId, async (tx) => {
    await requireBrand(tx, ctx, brandId);
    const [products, total] = await Promise.all([
      tx.catalogProduct.findMany({ where: { brandId }, orderBy: { title: "asc" }, take: 50 }),
      tx.catalogProduct.count({ where: { brandId } }),
    ]);
    return { products, total };
  });
}
