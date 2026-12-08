"use server";

import { updateMyAlertPreferences } from "@acknowleg/domain/notifications";
import { revalidatePath } from "next/cache";
import { runAction } from "@/server/action-state";
import { requireTenant } from "@/server/tenant";
import type { ActionState } from "@/shared/utilities/action-state";

/**
 * The form lists every option as a checkbox meaning "notify me". Unchecked options become the
 * stored opt-outs, so new alert kinds and new brands stay enabled by default.
 */
export async function updateAlertPreferencesAction(
  orgSlug: string,
  options: { kinds: string[]; brandIds: string[] },
  _prev: ActionState,
  form: FormData,
): Promise<ActionState> {
  const ctx = await requireTenant(orgSlug);
  const enabledKinds = new Set(form.getAll("kind").map(String));
  const enabledBrands = new Set(form.getAll("brand").map(String));
  return runAction("notification.preferences", async () => {
    await updateMyAlertPreferences(ctx, {
      disabledKinds: options.kinds.filter((kind) => !enabledKinds.has(kind)),
      mutedBrandIds: options.brandIds.filter((id) => !enabledBrands.has(id)),
    });
    revalidatePath(`/o/${orgSlug}/settings/alerts`);
    return "Alert preferences saved";
  });
}
