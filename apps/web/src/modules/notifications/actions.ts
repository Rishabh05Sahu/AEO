"use server";

import { markAllNotificationsRead, markNotificationRead } from "@acknowleg/domain/notifications";
import type { Route } from "next";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { runAction } from "@/server/action-state";
import { requireTenant } from "@/server/tenant";
import type { ActionState } from "@/shared/utilities/action-state";
import { safeRedirectPath } from "@/shared/utilities/safe-redirect";

/** Marks one notification read and opens its target inside the organization. */
export async function openNotificationAction(
  orgSlug: string,
  notificationId: string,
  link: string | null,
  _prev: ActionState,
): Promise<ActionState> {
  const ctx = await requireTenant(orgSlug);
  const state = await runAction("notification.open", async () => {
    await markNotificationRead(ctx, notificationId);
    return "Opened";
  });
  if (state.status !== "success") return state;
  revalidatePath(`/o/${orgSlug}`, "layout");
  redirect(safeRedirectPath(link ? `/o/${orgSlug}/${link}` : null, `/o/${orgSlug}/notifications` as Route));
}

export async function markAllReadAction(orgSlug: string, _prev: ActionState): Promise<ActionState> {
  const ctx = await requireTenant(orgSlug);
  return runAction("notification.mark_all_read", async () => {
    const count = await markAllNotificationsRead(ctx);
    revalidatePath(`/o/${orgSlug}`, "layout");
    return count ? `${count} notification${count === 1 ? "" : "s"} marked as read` : "Nothing to mark";
  });
}
