"use server";

import { setLeadPush } from "@acknowleg/domain/leads";
import { beginHubSpotInstall, disconnectCrm, requestCrmSync } from "@acknowleg/domain/revenue";
import type { Route } from "next";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { runAction } from "@/server/action-state";
import { getJobQueue } from "@/server/job-queue";
import { sealValue } from "@/server/signed-cookie";
import { requireTenant } from "@/server/tenant";
import { HUBSPOT_COOKIE_PATH, HUBSPOT_STATE_COOKIE } from "./hubspot-cookie";
import type { ActionState } from "@/shared/utilities/action-state";

const revenuePath = (orgSlug: string, brandId: string) => `/o/${orgSlug}/brands/${brandId}/revenue`;

/** Starts "Connect HubSpot": the state goes into a signed httpOnly cookie, then the admin approves on HubSpot. */
export async function connectHubSpotAction(orgSlug: string, brandId: string, _prev: ActionState) {
  const ctx = await requireTenant(orgSlug);
  let target = "";
  const state = await runAction("revenue.hubspot_connect", async () => {
    const install = await beginHubSpotInstall(ctx, brandId, {
      orgSlug,
      redirectUri: `${(process.env.APP_URL ?? "").replace(/\/$/, "")}/api/integrations/hubspot/callback`,
    });
    (await cookies()).set(HUBSPOT_STATE_COOKIE, sealValue(install.state), {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: HUBSPOT_COOKIE_PATH,
      maxAge: 600,
    });
    target = install.url;
    return "Redirecting to HubSpot…";
  });
  if (state.status === "success") redirect(target as Route);
  return state;
}

export async function syncCrmAction(orgSlug: string, brandId: string, _prev: ActionState) {
  const ctx = await requireTenant(orgSlug);
  return runAction("revenue.hubspot_sync", async () => {
    await requestCrmSync(ctx, getJobQueue(), brandId);
    revalidatePath(revenuePath(orgSlug, brandId));
    return "Syncing HubSpot…";
  });
}

export async function disconnectCrmAction(orgSlug: string, brandId: string, _prev: ActionState) {
  const ctx = await requireTenant(orgSlug);
  return runAction("revenue.hubspot_disconnect", async () => {
    await disconnectCrm(ctx, brandId);
    revalidatePath(revenuePath(orgSlug, brandId));
    return "HubSpot disconnected";
  });
}

export async function setLeadPushAction(orgSlug: string, brandId: string, enabled: boolean, _prev: ActionState) {
  const ctx = await requireTenant(orgSlug);
  return runAction("revenue.lead_push", async () => {
    await setLeadPush(ctx, brandId, enabled);
    revalidatePath(revenuePath(orgSlug, brandId));
    return enabled ? "New leads will be sent to HubSpot" : "Leads are no longer sent to HubSpot";
  });
}
