import "server-only";
import { isAppError } from "@acknowleg/core";
import { resolveTenantBySlug, type TenantContext } from "@acknowleg/tenancy";
import { notFound } from "next/navigation";
import { cache } from "react";
import { requireUser } from "./session";

/**
 * Resolves the tenant for a page or action from the URL slug and the verified session.
 * Non-members get a 404, so organization existence is not disclosed.
 */
export const requireTenant = cache(async (orgSlug: string): Promise<TenantContext> => {
  const user = await requireUser();
  try {
    return await resolveTenantBySlug(user.id, orgSlug);
  } catch (error) {
    if (isAppError(error) && error.code === "NOT_FOUND") notFound();
    throw error;
  }
});
