"use server";

import {
  addProjectComment,
  addProjectMetric,
  addTask,
  convertOpportunity,
  createProject,
  decideOpportunity,
  requestDetection,
  setProjectStatus,
  updateTask,
} from "@acknowleg/domain/opportunities";
import type { Route } from "next";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { runAction } from "@/server/action-state";
import { getJobQueue } from "@/server/job-queue";
import { requireTenant } from "@/server/tenant";
import type { ActionState } from "@/shared/utilities/action-state";

const base = (orgSlug: string, brandId: string) => `/o/${orgSlug}/brands/${brandId}`;
const field = (form: FormData, key: string) => {
  const value = form.get(key);
  return typeof value === "string" ? value.trim() : undefined;
};

export async function detectAction(orgSlug: string, brandId: string, _prev: ActionState) {
  const ctx = await requireTenant(orgSlug);
  return runAction("opportunities.detect", async () => {
    await requestDetection(ctx, getJobQueue(), brandId);
    revalidatePath(`${base(orgSlug, brandId)}/opportunities`);
    return "Looking for opportunities…";
  });
}

export async function decideOpportunityAction(
  orgSlug: string,
  brandId: string,
  opportunityId: string,
  decision: { action: "dismiss" | "reopen" } | { action: "snooze"; days: number },
  _prev: ActionState,
) {
  const ctx = await requireTenant(orgSlug);
  return runAction("opportunities.decide", async () => {
    await decideOpportunity(ctx, brandId, opportunityId, decision);
    revalidatePath(`${base(orgSlug, brandId)}/opportunities`);
    return decision.action === "dismiss" ? "Dismissed" : decision.action === "snooze" ? "Snoozed" : "Reopened";
  });
}

export async function convertOpportunityAction(
  orgSlug: string,
  brandId: string,
  opportunityId: string,
  _prev: ActionState,
) {
  const ctx = await requireTenant(orgSlug);
  let projectId = "";
  const state = await runAction("opportunities.convert", async () => {
    projectId = (await convertOpportunity(ctx, brandId, opportunityId)).id;
    return "Project created";
  });
  if (state.status === "success") redirect(`${base(orgSlug, brandId)}/projects/${projectId}` as Route);
  return state;
}

export async function createProjectAction(orgSlug: string, brandId: string, _prev: ActionState, form: FormData) {
  const ctx = await requireTenant(orgSlug);
  let projectId = "";
  const state = await runAction("projects.create", async () => {
    projectId = (
      await createProject(ctx, brandId, {
        name: field(form, "name"),
        objective: field(form, "objective"),
        ownerId: field(form, "ownerId"),
        dueDate: field(form, "dueDate"),
      })
    ).id;
    return "Project created";
  });
  if (state.status === "success") redirect(`${base(orgSlug, brandId)}/projects/${projectId}` as Route);
  return state;
}

/** Runs a project mutation and refreshes the project page. */
async function onProject(
  orgSlug: string,
  brandId: string,
  projectId: string,
  name: string,
  body: (ctx: Awaited<ReturnType<typeof requireTenant>>) => Promise<string>,
) {
  const ctx = await requireTenant(orgSlug);
  return runAction(name, async () => {
    const message = await body(ctx);
    revalidatePath(`${base(orgSlug, brandId)}/projects/${projectId}`);
    revalidatePath(`${base(orgSlug, brandId)}/projects`);
    return message;
  });
}

export async function addTaskAction(
  orgSlug: string,
  brandId: string,
  projectId: string,
  _prev: ActionState,
  form: FormData,
) {
  return onProject(orgSlug, brandId, projectId, "projects.task_add", async (ctx) => {
    await addTask(ctx, brandId, projectId, {
      title: field(form, "title"),
      assigneeId: field(form, "assigneeId"),
      dueDate: field(form, "dueDate"),
    });
    return "Task added";
  });
}

export async function setTaskStatusAction(
  orgSlug: string,
  brandId: string,
  projectId: string,
  taskId: string,
  status: "todo" | "in_progress" | "done",
  _prev: ActionState,
) {
  return onProject(orgSlug, brandId, projectId, "projects.task_status", async (ctx) => {
    await updateTask(ctx, brandId, projectId, taskId, { status });
    return status === "done" ? "Task done" : "Task updated";
  });
}

export async function addMetricAction(
  orgSlug: string,
  brandId: string,
  projectId: string,
  _prev: ActionState,
  form: FormData,
) {
  return onProject(orgSlug, brandId, projectId, "projects.metric_add", async (ctx) => {
    const kind = field(form, "kind");
    await addProjectMetric(ctx, brandId, projectId, {
      kind,
      promptId: kind === "prompt_mention_rate" ? field(form, "promptId") : undefined,
      competitorId: kind === "competitor_mention_rate" ? field(form, "competitorId") : undefined,
      domain: kind === "domain_citation_rate" ? field(form, "domain") : undefined,
    });
    return "Tracking started; baseline measured";
  });
}

export async function addCommentAction(
  orgSlug: string,
  brandId: string,
  projectId: string,
  _prev: ActionState,
  form: FormData,
) {
  return onProject(orgSlug, brandId, projectId, "projects.comment", async (ctx) => {
    await addProjectComment(ctx, brandId, projectId, { body: field(form, "body") });
    return "Comment added";
  });
}

export async function setProjectStatusAction(
  orgSlug: string,
  brandId: string,
  projectId: string,
  status: "active" | "completed" | "archived",
  _prev: ActionState,
) {
  return onProject(orgSlug, brandId, projectId, "projects.status", async (ctx) => {
    await setProjectStatus(ctx, brandId, projectId, status);
    return status === "completed"
      ? "Project completed"
      : status === "archived"
        ? "Project archived"
        : "Project reopened";
  });
}
