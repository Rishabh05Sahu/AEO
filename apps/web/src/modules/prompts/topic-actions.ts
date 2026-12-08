"use server";

import { mergeTopics, movePromptToTopic, renameTopic, requestTopicGrouping } from "@acknowleg/domain/prompts";
import { revalidatePath } from "next/cache";
import { runAction } from "@/server/action-state";
import { getJobQueue } from "@/server/job-queue";
import { requireTenant } from "@/server/tenant";
import type { ActionState } from "@/shared/utilities/action-state";

function refresh(orgSlug: string, brandId: string) {
  revalidatePath(`/o/${orgSlug}/brands/${brandId}/prompts`);
  revalidatePath(`/o/${orgSlug}/brands/${brandId}`);
}

export async function groupPromptsAction(orgSlug: string, brandId: string, _prev: ActionState): Promise<ActionState> {
  const ctx = await requireTenant(orgSlug);
  return runAction("prompt.topics", async () => {
    await requestTopicGrouping(ctx, getJobQueue(), brandId);
    refresh(orgSlug, brandId);
    return "Grouping prompts…";
  });
}

export async function renameTopicAction(
  orgSlug: string,
  brandId: string,
  topicId: string,
  _prev: ActionState,
  form: FormData,
): Promise<ActionState> {
  const ctx = await requireTenant(orgSlug);
  return runAction("prompt.topic_rename", async () => {
    await renameTopic(ctx, brandId, topicId, { name: form.get("name") });
    refresh(orgSlug, brandId);
    return "Topic renamed";
  });
}

export async function movePromptAction(
  orgSlug: string,
  brandId: string,
  promptId: string,
  _prev: ActionState,
  form: FormData,
): Promise<ActionState> {
  const ctx = await requireTenant(orgSlug);
  return runAction("prompt.topic_move", async () => {
    await movePromptToTopic(ctx, brandId, promptId, { destination: form.get("destination") });
    refresh(orgSlug, brandId);
    return "Prompt moved";
  });
}

export async function mergeTopicAction(
  orgSlug: string,
  brandId: string,
  topicId: string,
  _prev: ActionState,
  form: FormData,
): Promise<ActionState> {
  const ctx = await requireTenant(orgSlug);
  return runAction("prompt.topic_merge", async () => {
    await mergeTopics(ctx, brandId, topicId, { targetId: form.get("targetId") });
    refresh(orgSlug, brandId);
    return "Topics merged";
  });
}
