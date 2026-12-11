"use server";

import { createPrompt, deletePrompt, updatePrompt } from "@statwide/domain/prompts";
import { revalidatePath } from "next/cache";
import { runAction } from "@/server/action-state";
import { requireTenant } from "@/server/tenant";
import type { ActionState } from "@/shared/utilities/action-state";

const brandPath = (orgSlug: string, brandId: string) => `/o/${orgSlug}/brands/${brandId}`;

export async function createPromptAction(
  orgSlug: string,
  brandId: string,
  _prev: ActionState,
  form: FormData,
): Promise<ActionState> {
  const ctx = await requireTenant(orgSlug);
  return runAction("prompt.create", async () => {
    await createPrompt(ctx, brandId, {
      text: form.get("text"),
      country: form.get("country") || undefined,
      language: form.get("language") || undefined,
    });
    revalidatePath(brandPath(orgSlug, brandId), "layout");
    return "Prompt added";
  });
}

export async function setPromptActiveAction(
  orgSlug: string,
  brandId: string,
  promptId: string,
  isActive: boolean,
  _prev: ActionState,
): Promise<ActionState> {
  const ctx = await requireTenant(orgSlug);
  return runAction("prompt.toggle", async () => {
    await updatePrompt(ctx, promptId, { isActive });
    revalidatePath(brandPath(orgSlug, brandId), "layout");
    return isActive ? "Prompt resumed" : "Prompt paused";
  });
}

export async function deletePromptAction(
  orgSlug: string,
  brandId: string,
  promptId: string,
  _prev: ActionState,
): Promise<ActionState> {
  const ctx = await requireTenant(orgSlug);
  return runAction("prompt.delete", async () => {
    await deletePrompt(ctx, promptId);
    revalidatePath(brandPath(orgSlug, brandId), "layout");
    return "Prompt deleted";
  });
}
