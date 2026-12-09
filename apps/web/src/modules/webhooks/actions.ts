"use server";

import {
  createWebhookEndpoint,
  deleteWebhookEndpoint,
  rotateWebhookSecret,
  sendTestWebhook,
  setWebhookActive,
} from "@statwide/domain/webhooks";
import { revalidatePath } from "next/cache";
import { runAction } from "@/server/action-state";
import { getJobQueue } from "@/server/job-queue";
import { requireTenant } from "@/server/tenant";
import type { ActionState } from "@/shared/utilities/action-state";

const path = (orgSlug: string) => `/o/${orgSlug}/settings/webhooks`;

/** The signing secret is returned once in `value`. */
export async function createEndpointAction(orgSlug: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  const ctx = await requireTenant(orgSlug);
  let secret = "";
  const state = await runAction("webhooks.create", async () => {
    secret = (
      await createWebhookEndpoint(ctx, {
        url: form.get("url"),
        description: form.get("description") ?? "",
        format: form.get("format") ?? "statwide",
        events: form.getAll("event").filter((v) => typeof v === "string"),
      })
    ).secret;
    revalidatePath(path(orgSlug));
    return "Endpoint added. Copy the signing secret now: it will not be shown again.";
  });
  return state.status === "success" ? { ...state, value: secret } : state;
}

export async function rotateSecretAction(
  orgSlug: string,
  endpointId: string,
  _prev: ActionState,
): Promise<ActionState> {
  const ctx = await requireTenant(orgSlug);
  let secret = "";
  const state = await runAction("webhooks.rotate", async () => {
    secret = (await rotateWebhookSecret(ctx, endpointId)).secret;
    return "New signing secret (shown once):";
  });
  return state.status === "success" ? { ...state, value: secret } : state;
}

export async function testEndpointAction(orgSlug: string, endpointId: string, _prev: ActionState) {
  const ctx = await requireTenant(orgSlug);
  return runAction("webhooks.test", async () => {
    await sendTestWebhook(ctx, getJobQueue(), endpointId);
    revalidatePath(path(orgSlug));
    return "Test event queued";
  });
}

export async function setActiveAction(orgSlug: string, endpointId: string, active: boolean, _prev: ActionState) {
  const ctx = await requireTenant(orgSlug);
  return runAction("webhooks.active", async () => {
    await setWebhookActive(ctx, endpointId, active);
    revalidatePath(path(orgSlug));
    return active ? "Endpoint turned on" : "Endpoint paused";
  });
}

export async function deleteEndpointAction(orgSlug: string, endpointId: string, _prev: ActionState) {
  const ctx = await requireTenant(orgSlug);
  return runAction("webhooks.delete", async () => {
    await deleteWebhookEndpoint(ctx, endpointId);
    revalidatePath(path(orgSlug));
    return "Endpoint deleted";
  });
}
