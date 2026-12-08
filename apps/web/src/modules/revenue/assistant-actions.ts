"use server";

import { updateAssistantSettings } from "@acknowleg/domain/assistant";
import { revalidatePath } from "next/cache";
import { runAction } from "@/server/action-state";
import { requireTenant } from "@/server/tenant";
import type { ActionState } from "@/shared/utilities/action-state";

export async function updateAssistantAction(
  orgSlug: string,
  brandId: string,
  _prev: ActionState,
  form: FormData,
): Promise<ActionState> {
  const ctx = await requireTenant(orgSlug);
  return runAction("revenue.assistant_settings", async () => {
    const enabled = form.get("enabled") === "on";
    const greeting = form.get("greeting");
    await updateAssistantSettings(ctx, brandId, { enabled, greeting: typeof greeting === "string" ? greeting : "" });
    revalidatePath(`/o/${orgSlug}/brands/${brandId}/revenue/assistant`);
    return enabled ? "Assistant enabled" : "Assistant turned off";
  });
}
