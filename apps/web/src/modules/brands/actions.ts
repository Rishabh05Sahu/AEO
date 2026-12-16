"use server";

import { createBrand, deleteBrand, updateBrand } from "@statwide/domain/brands";
import type { Route } from "next";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { runAction } from "@/server/action-state";
import { requireTenant } from "@/server/tenant";
import type { ActionState } from "@/shared/utilities/action-state";

// Every action re-resolves the tenant from the session; bound arguments are never trusted for authorization.

function brandInput(form: FormData) {
  return {
    name: form.get("name"),
    domain: form.get("domain"),
    description: form.get("description") || undefined,
    aliases: form.get("aliases") ?? undefined,
  };
}

export async function createBrandAction(orgSlug: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  const ctx = await requireTenant(orgSlug);
  let brandId = "";
  const state = await runAction("brand.create", async () => {
    brandId = (await createBrand(ctx, brandInput(form))).id;
    // The organization layout lists brands in the sidebar; refresh it with the new one.
    revalidatePath(`/o/${orgSlug}`, "layout");
    return "Brand created";
  });
  if (state.status === "success") redirect(`/o/${orgSlug}/brands/${brandId}` as Route);
  return state;
}

export async function updateBrandAction(
  orgSlug: string,
  brandId: string,
  _prev: ActionState,
  form: FormData,
): Promise<ActionState> {
  const ctx = await requireTenant(orgSlug);
  return runAction("brand.update", async () => {
    await updateBrand(ctx, brandId, brandInput(form));
    revalidatePath(`/o/${orgSlug}`, "layout");
    return "Brand saved";
  });
}

export async function deleteBrandAction(orgSlug: string, brandId: string, _prev: ActionState): Promise<ActionState> {
  const ctx = await requireTenant(orgSlug);
  const state = await runAction("brand.delete", async () => {
    await deleteBrand(ctx, brandId);
    revalidatePath(`/o/${orgSlug}`, "layout");
    return "Brand deleted";
  });
  if (state.status === "success") redirect(`/o/${orgSlug}/brands` as Route);
  return state;
}
