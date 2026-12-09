"use server";

import { createLogDrain, deleteLogDrain } from "@statwide/domain/crawler-analytics";
import { revalidatePath } from "next/cache";
import { runAction } from "@/server/action-state";
import { requireTenant } from "@/server/tenant";
import type { ActionState } from "@/shared/utilities/action-state";

const websitePath = (orgSlug: string, brandId: string) => `/o/${orgSlug}/brands/${brandId}/website`;

/** A8: creates a log drain; its full URL is returned once in `value`. */
export async function createLogDrainAction(
  orgSlug: string,
  brandId: string,
  _prev: ActionState,
  form: FormData,
): Promise<ActionState> {
  const ctx = await requireTenant(orgSlug);
  let url = "";
  const state = await runAction("website.log_drain_create", async () => {
    const verify = form.get("verifyCode");
    const drain = await createLogDrain(ctx, brandId, {
      name: form.get("name"),
      verifyCode: typeof verify === "string" ? verify : "",
    });
    url = `${(process.env.APP_URL ?? "").replace(/\/$/, "")}/api/logs/drain/${drain.token}`;
    revalidatePath(websitePath(orgSlug, brandId));
    return "Drain created. Copy the URL now: it will not be shown again.";
  });
  return state.status === "success" ? { ...state, value: url } : state;
}

export async function deleteLogDrainAction(orgSlug: string, brandId: string, drainId: string, _prev: ActionState) {
  const ctx = await requireTenant(orgSlug);
  return runAction("website.log_drain_delete", async () => {
    await deleteLogDrain(ctx, brandId, drainId);
    revalidatePath(websitePath(orgSlug, brandId));
    return "Log drain deleted";
  });
}
