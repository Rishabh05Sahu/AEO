"use server";

import {
  beginGoogleInstall,
  disconnectGoogle,
  requestGoogleSync,
  requestSearchSync,
  selectGa4Property,
  selectSearchConsoleSite,
  type GoogleProduct,
} from "@statwide/domain/google";
import type { Route } from "next";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { runAction } from "@/server/action-state";
import { getJobQueue } from "@/server/job-queue";
import { sealValue } from "@/server/signed-cookie";
import { requireTenant } from "@/server/tenant";
import type { ActionState } from "@/shared/utilities/action-state";
import { GOOGLE_COOKIE_PATH, GOOGLE_STATE_COOKIE } from "./cookie";

const promptsPath = (orgSlug: string, brandId: string) => `/o/${orgSlug}/brands/${brandId}/prompts`;

/** Starts "Connect Google": the state goes into a signed httpOnly cookie, then the admin consents on Google. */
export async function connectGoogleAction(
  orgSlug: string,
  brandId: string,
  product: GoogleProduct,
  _prev: ActionState,
) {
  const ctx = await requireTenant(orgSlug);
  let target = "";
  const state = await runAction("google.connect", async () => {
    const install = await beginGoogleInstall(ctx, brandId, {
      orgSlug,
      product,
      redirectUri: `${(process.env.APP_URL ?? "").replace(/\/$/, "")}/api/integrations/google/callback`,
    });
    (await cookies()).set(GOOGLE_STATE_COOKIE, sealValue(install.state), {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: GOOGLE_COOKIE_PATH,
      maxAge: 600,
    });
    target = install.url;
    return "Redirecting to Google…";
  });
  if (state.status === "success") redirect(target as Route);
  return state;
}

export async function selectSiteAction(orgSlug: string, brandId: string, _prev: ActionState, form: FormData) {
  const ctx = await requireTenant(orgSlug);
  return runAction("google.select_site", async () => {
    await selectSearchConsoleSite(ctx, getJobQueue(), brandId, form.get("site"));
    revalidatePath(promptsPath(orgSlug, brandId));
    return "Property saved; syncing…";
  });
}

export async function syncSearchAction(orgSlug: string, brandId: string, _prev: ActionState) {
  const ctx = await requireTenant(orgSlug);
  return runAction("google.sync", async () => {
    await requestSearchSync(ctx, getJobQueue(), brandId);
    revalidatePath(promptsPath(orgSlug, brandId));
    return "Syncing Search Console… refresh in a minute.";
  });
}

export async function disconnectGoogleAction(orgSlug: string, brandId: string, _prev: ActionState) {
  const ctx = await requireTenant(orgSlug);
  return runAction("google.disconnect", async () => {
    await disconnectGoogle(ctx, brandId);
    revalidatePath(promptsPath(orgSlug, brandId));
    return "Google disconnected";
  });
}

const resultsPath = (orgSlug: string, brandId: string) => `/o/${orgSlug}/brands/${brandId}/revenue/results`;

export async function selectGa4Action(orgSlug: string, brandId: string, _prev: ActionState, form: FormData) {
  const ctx = await requireTenant(orgSlug);
  return runAction("google.select_ga4", async () => {
    await selectGa4Property(ctx, getJobQueue(), brandId, form.get("property"));
    revalidatePath(resultsPath(orgSlug, brandId));
    return "GA4 property saved; syncing…";
  });
}

export async function syncGa4Action(orgSlug: string, brandId: string, _prev: ActionState) {
  const ctx = await requireTenant(orgSlug);
  return runAction("google.sync_ga4", async () => {
    await requestGoogleSync(ctx, getJobQueue(), brandId, "analytics");
    revalidatePath(resultsPath(orgSlug, brandId));
    return "Syncing GA4… refresh in a minute.";
  });
}
