"use server";

import { acceptPromptSuggestion, dismissPromptSuggestion, requestPromptSuggestions } from "@statwide/domain/prompts";
import { revalidatePath } from "next/cache";
import { runAction } from "@/server/action-state";
import { getJobQueue } from "@/server/job-queue";
import { requireTenant } from "@/server/tenant";
import type { ActionState } from "@/shared/utilities/action-state";

const brandPath = (orgSlug: string, brandId: string) => `/o/${orgSlug}/brands/${brandId}`;

export async function requestSuggestionsAction(
  orgSlug: string,
  brandId: string,
  _prev: ActionState,
  form: FormData,
): Promise<ActionState> {
  const ctx = await requireTenant(orgSlug);
  return runAction("prompt.suggest", async () => {
    await requestPromptSuggestions(ctx, getJobQueue(), brandId, {
      category: form.get("category"),
      country: form.get("country") || undefined,
      language: form.get("language") || undefined,
    });
    revalidatePath(`${brandPath(orgSlug, brandId)}/prompts`);
    return "Generating suggestions…";
  });
}

export async function acceptSuggestionAction(
  orgSlug: string,
  brandId: string,
  suggestionId: string,
  _prev: ActionState,
): Promise<ActionState> {
  const ctx = await requireTenant(orgSlug);
  return runAction("prompt.suggestion_accept", async () => {
    await acceptPromptSuggestion(ctx, suggestionId);
    revalidatePath(brandPath(orgSlug, brandId), "layout");
    return "Prompt added";
  });
}

export async function dismissSuggestionAction(
  orgSlug: string,
  brandId: string,
  suggestionId: string,
  _prev: ActionState,
): Promise<ActionState> {
  const ctx = await requireTenant(orgSlug);
  return runAction("prompt.suggestion_dismiss", async () => {
    await dismissPromptSuggestion(ctx, suggestionId);
    revalidatePath(`${brandPath(orgSlug, brandId)}/prompts`);
    return "Suggestion dismissed";
  });
}
