"use server";

import { requestPageInventory, setInventorySchedule } from "@acknowleg/domain/website";
import { revalidatePath } from "next/cache";
import { runAction } from "@/server/action-state";
import { getJobQueue } from "@/server/job-queue";
import { requireTenant } from "@/server/tenant";
import type { ActionState } from "@/shared/utilities/action-state";

export async function runPageInventoryAction(
  orgSlug: string,
  brandId: string,
  _prev: ActionState,
): Promise<ActionState> {
  const ctx = await requireTenant(orgSlug);
  return runAction("website.inventory", async () => {
    await requestPageInventory(ctx, getJobQueue(), brandId);
    revalidatePath(`/o/${orgSlug}/brands/${brandId}/website`);
    return "Inventory queued";
  });
}

export async function setInventoryScheduleAction(
  orgSlug: string,
  brandId: string,
  _prev: ActionState,
  form: FormData,
): Promise<ActionState> {
  const ctx = await requireTenant(orgSlug);
  return runAction("website.inventory_schedule", async () => {
    const schedule = await setInventorySchedule(ctx, brandId, { frequency: form.get("frequency") });
    revalidatePath(`/o/${orgSlug}/brands/${brandId}/website`);
    return schedule?.isEnabled ? `Inventory refresh scheduled ${schedule.frequency}` : "Automatic refresh turned off";
  });
}
