import "server-only";
import { isAppError } from "@acknowleg/core";
import { getBrand } from "@acknowleg/domain/brands";
import { notFound } from "next/navigation";
import { cache } from "react";
import { requireTenant } from "@/server/tenant";

/** Tenant + brand for brand-scoped pages; foreign or missing brands render a 404. Memoized per request. */
export const loadBrand = cache(async (orgSlug: string, brandId: string) => {
  const ctx = await requireTenant(orgSlug);
  try {
    return { ctx, brand: await getBrand(ctx, brandId) };
  } catch (error) {
    if (isAppError(error) && error.code === "NOT_FOUND") notFound();
    throw error;
  }
});

/** Runs a domain call for a page and turns NOT_FOUND into a 404. */
export async function orNotFound<T>(load: () => Promise<T>): Promise<T> {
  try {
    return await load();
  } catch (error) {
    if (isAppError(error) && error.code === "NOT_FOUND") notFound();
    throw error;
  }
}
