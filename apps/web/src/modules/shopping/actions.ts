"use server";

import { createShoppingPrompts, requestRescan } from "@acknowleg/domain/shopping";
import { revalidatePath } from "next/cache";
import { runAction } from "@/server/action-state";
import { getJobQueue } from "@/server/job-queue";
import { requireTenant } from "@/server/tenant";
import type { ActionState } from "@/shared/utilities/action-state";

const shoppingPath = (orgSlug: string, brandId: string) => `/o/${orgSlug}/brands/${brandId}/shopping`;

export async function createShoppingPromptsAction(
  orgSlug: string,
  brandId: string,
  _prev: ActionState,
  form: FormData,
) {
  const ctx = await requireTenant(orgSlug);
  return runAction("shopping.prompts", async () => {
    const result = await createShoppingPrompts(ctx, brandId, {
      productIds: form.getAll("productId").filter((v) => typeof v === "string"),
      templates: form.getAll("template").filter((v) => typeof v === "string"),
      country: form.get("country") || undefined,
    });
    revalidatePath(shoppingPath(orgSlug, brandId));
    return `Added ${result.created} prompt${result.created === 1 ? "" : "s"}${result.skipped ? ` (${result.skipped} already tracked)` : ""}; they run on the brand's monitoring schedule`;
  });
}

export async function rescanAction(orgSlug: string, brandId: string, _prev: ActionState) {
  const ctx = await requireTenant(orgSlug);
  return runAction("shopping.rescan", async () => {
    await requestRescan(ctx, getJobQueue(), brandId);
    revalidatePath(shoppingPath(orgSlug, brandId));
    return "Rescanning recent answers for your products…";
  });
}
