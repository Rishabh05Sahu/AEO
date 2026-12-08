"use server";

import { requestPromptRuns, requestSentimentBackfill, setSchedule } from "@acknowleg/domain/visibility";
import { revalidatePath } from "next/cache";
import { runAction } from "@/server/action-state";
import { getJobQueue } from "@/server/job-queue";
import { requireTenant } from "@/server/tenant";
import type { ActionState } from "@/shared/utilities/action-state";

export async function runMonitoringAction(orgSlug: string, brandId: string, _prev: ActionState): Promise<ActionState> {
  const ctx = await requireTenant(orgSlug);
  return runAction("visibility.run", async () => {
    const { queued } = await requestPromptRuns(ctx, getJobQueue(), brandId);
    revalidatePath(`/o/${orgSlug}/brands/${brandId}`);
    return `${queued} prompt run${queued === 1 ? "" : "s"} queued`;
  });
}

export async function setScheduleAction(
  orgSlug: string,
  brandId: string,
  _prev: ActionState,
  form: FormData,
): Promise<ActionState> {
  const ctx = await requireTenant(orgSlug);
  return runAction("visibility.schedule", async () => {
    const schedule = await setSchedule(ctx, brandId, { frequency: form.get("frequency") });
    revalidatePath(`/o/${orgSlug}/brands/${brandId}`);
    return schedule?.isEnabled ? `Monitoring scheduled ${schedule.frequency}` : "Automatic monitoring turned off";
  });
}

export async function analyzeSentimentAction(
  orgSlug: string,
  brandId: string,
  _prev: ActionState,
): Promise<ActionState> {
  const ctx = await requireTenant(orgSlug);
  return runAction("visibility.sentiment", async () => {
    await requestSentimentBackfill(ctx, getJobQueue(), brandId);
    revalidatePath(`/o/${orgSlug}/brands/${brandId}`);
    return "Sentiment analysis queued";
  });
}
