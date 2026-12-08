"use server";

import {
  controlRun,
  createWorkflow,
  decideApproval,
  saveWorkflowVersion,
  setWorkflowSchedule,
  setWorkflowStatus,
  startRun,
} from "@acknowleg/domain/workflows";
import type { Route } from "next";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { runAction } from "@/server/action-state";
import { getJobQueue } from "@/server/job-queue";
import { requireTenant } from "@/server/tenant";
import type { ActionState } from "@/shared/utilities/action-state";

const agentsPath = (orgSlug: string, brandId: string) => `/o/${orgSlug}/brands/${brandId}/agents`;
const refresh = (orgSlug: string, brandId: string) => revalidatePath(agentsPath(orgSlug, brandId), "layout");

export async function createWorkflowAction(orgSlug: string, brandId: string, _prev: ActionState, form: FormData) {
  const ctx = await requireTenant(orgSlug);
  let id = "";
  const state = await runAction("workflows.create", async () => {
    id = (await createWorkflow(ctx, brandId, { name: form.get("name"), template: form.get("template") })).id;
    return "Workflow created";
  });
  if (state.status === "success") redirect(`${agentsPath(orgSlug, brandId)}/${id}` as Route);
  return state;
}

export async function saveVersionAction(
  orgSlug: string,
  brandId: string,
  workflowId: string,
  _prev: ActionState,
  form: FormData,
) {
  const ctx = await requireTenant(orgSlug);
  let definition: unknown;
  try {
    const raw = form.get("definition");
    definition = JSON.parse(typeof raw === "string" ? raw : "");
  } catch {
    return { status: "error", message: "The definition is not valid JSON" } satisfies ActionState;
  }
  return runAction("workflows.save_version", async () => {
    const version = await saveWorkflowVersion(ctx, brandId, workflowId, definition);
    refresh(orgSlug, brandId);
    return `Saved version ${version.number}`;
  });
}

export async function scheduleAction(
  orgSlug: string,
  brandId: string,
  workflowId: string,
  _prev: ActionState,
  form: FormData,
) {
  const ctx = await requireTenant(orgSlug);
  return runAction("workflows.schedule", async () => {
    await setWorkflowSchedule(ctx, brandId, workflowId, { schedule: form.get("schedule") });
    refresh(orgSlug, brandId);
    return "Schedule saved";
  });
}

export async function workflowStatusAction(
  orgSlug: string,
  brandId: string,
  workflowId: string,
  status: "active" | "paused" | "archived",
  _prev: ActionState,
) {
  const ctx = await requireTenant(orgSlug);
  const state = await runAction("workflows.status", async () => {
    await setWorkflowStatus(ctx, brandId, workflowId, status);
    refresh(orgSlug, brandId);
    return `Workflow ${status}`;
  });
  if (state.status === "success" && status === "archived") redirect(agentsPath(orgSlug, brandId) as Route);
  return state;
}

export async function runNowAction(orgSlug: string, brandId: string, workflowId: string, _prev: ActionState) {
  const ctx = await requireTenant(orgSlug);
  let runId = "";
  const state = await runAction("workflows.run", async () => {
    runId = (await startRun(ctx, getJobQueue(), workflowId)).id;
    return "Run started";
  });
  if (state.status === "success") redirect(`${agentsPath(orgSlug, brandId)}/runs/${runId}` as Route);
  return state;
}

export async function controlRunAction(
  orgSlug: string,
  brandId: string,
  runId: string,
  action: "pause" | "resume" | "cancel" | "retry",
  _prev: ActionState,
) {
  const ctx = await requireTenant(orgSlug);
  return runAction(`workflows.run_${action}`, async () => {
    await controlRun(ctx, getJobQueue(), runId, action);
    refresh(orgSlug, brandId);
    return { pause: "Pausing at the next step", resume: "Resumed", cancel: "Cancelled", retry: "Retrying" }[action];
  });
}

export async function decideApprovalAction(
  orgSlug: string,
  brandId: string,
  approvalId: string,
  _prev: ActionState,
  form: FormData,
) {
  const ctx = await requireTenant(orgSlug);
  return runAction("workflows.approval", async () => {
    const decision = form.get("decision");
    await decideApproval(ctx, getJobQueue(), approvalId, { decision, comment: form.get("comment") || undefined });
    refresh(orgSlug, brandId);
    return decision === "approved" ? "Approved; the run continues" : "Rejected; the run ended";
  });
}
