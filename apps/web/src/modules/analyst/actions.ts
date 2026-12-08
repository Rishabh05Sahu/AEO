"use server";

import { askFollowUp, startConversation } from "@acknowleg/domain/analyst";
import { createProject } from "@acknowleg/domain/opportunities";
import type { Route } from "next";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { runAction } from "@/server/action-state";
import { getJobQueue } from "@/server/job-queue";
import { requireTenant } from "@/server/tenant";
import type { ActionState } from "@/shared/utilities/action-state";

const analystPath = (orgSlug: string, brandId: string) => `/o/${orgSlug}/brands/${brandId}/analyst`;

export async function startConversationAction(orgSlug: string, brandId: string, _prev: ActionState, form: FormData) {
  const ctx = await requireTenant(orgSlug);
  let conversationId = "";
  const state = await runAction("analyst.start", async () => {
    conversationId = (await startConversation(ctx, getJobQueue(), brandId, { question: form.get("question") })).id;
    return "Thinking…";
  });
  if (state.status === "success") redirect(`${analystPath(orgSlug, brandId)}/${conversationId}` as Route);
  return state;
}

export async function followUpAction(
  orgSlug: string,
  brandId: string,
  conversationId: string,
  _prev: ActionState,
  form: FormData,
) {
  const ctx = await requireTenant(orgSlug);
  return runAction("analyst.follow_up", async () => {
    await askFollowUp(ctx, getJobQueue(), conversationId, { question: form.get("question") });
    revalidatePath(`${analystPath(orgSlug, brandId)}/${conversationId}`);
    return "Thinking…";
  });
}

/** "Create project" on a suggested action: the member decides; the analyst never acts by itself. */
export async function projectFromActionAction(
  orgSlug: string,
  brandId: string,
  action: { title: string; question: string },
  _prev: ActionState,
) {
  const ctx = await requireTenant(orgSlug);
  let projectId = "";
  const state = await runAction("analyst.create_project", async () => {
    projectId = (
      await createProject(ctx, brandId, {
        name: action.title.slice(0, 150),
        objective: `From the analyst, asked: ${action.question}`.slice(0, 1000),
      })
    ).id;
    return "Project created";
  });
  if (state.status === "success") redirect(`/o/${orgSlug}/brands/${brandId}/projects/${projectId}` as Route);
  return state;
}
