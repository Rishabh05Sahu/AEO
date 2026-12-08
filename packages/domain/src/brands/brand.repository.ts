import type { Prisma, Tx } from "@acknowleg/db";

export function findBrands(tx: Tx, organizationId: string) {
  return tx.brand.findMany({ where: { organizationId }, orderBy: { name: "asc" } });
}

export function findBrand(tx: Tx, organizationId: string, brandId: string) {
  return tx.brand.findFirst({ where: { id: brandId, organizationId } });
}

export function insertBrand(tx: Tx, data: Prisma.BrandUncheckedCreateInput) {
  return tx.brand.create({ data });
}

export function updateBrandById(tx: Tx, brandId: string, data: Prisma.BrandUncheckedUpdateInput) {
  return tx.brand.update({ where: { id: brandId }, data });
}

export function deleteBrandById(tx: Tx, brandId: string) {
  return tx.brand.delete({ where: { id: brandId } });
}
