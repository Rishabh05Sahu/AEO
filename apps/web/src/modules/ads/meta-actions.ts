"use server";

import {
  beginMetaInstall,
  connectLeadPage,
  disconnectMeta,
  linkMetaAdAccount,
  createAiVisitorAudience,
  requestAudienceSync,
  requestMetaSync,
  setConversionsApi,
} from "@statwide/domain/meta";
import type { Route } from "next";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { runAction } from "@/server/action-state";
import { getJobQueue } from "@/server/job-queue";
import { sealValue } from "@/server/signed-cookie";
import { requireTenant } from "@/server/tenant";
import type { ActionState } from "@/shared/utilities/action-state";
import { META_COOKIE_PATH, META_STATE_COOKIE } from "./meta-cookie";

const metaPath = (orgSlug: string, brandId: string) => `/o/${orgSlug}/brands/${brandId}/ads/meta`;
const text = (form: FormData, name: string) => {
  const value = form.get(name);
  return typeof value === "string" ? value : "";
};

export async function connectMetaAction(orgSlug: string, brandId: string, _prev: ActionState) {
  const ctx = await requireTenant(orgSlug);
  let target = "";
  const state = await runAction("ads.meta_connect", async () => {
    const install = await beginMetaInstall(ctx, brandId, {
      orgSlug,
      redirectUri: `${(process.env.APP_URL ?? "").replace(/\/$/, "")}/api/integrations/meta/callback`,
    });
    (await cookies()).set(META_STATE_COOKIE, sealValue(install.state), {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: META_COOKIE_PATH,
      maxAge: 600,
    });
    target = install.url;
    return "Redirecting to Facebook…";
  });
  if (state.status === "success") redirect(target as Route);
  return state;
}

export async function linkMetaAccountAction(orgSlug: string, brandId: string, externalId: string, _prev: ActionState) {
  const ctx = await requireTenant(orgSlug);
  return runAction("ads.meta_link", async () => {
    await linkMetaAdAccount(ctx, brandId, externalId, getJobQueue());
    revalidatePath(metaPath(orgSlug, brandId));
    return "Ad account linked; the first sync is running";
  });
}

export async function syncMetaAction(orgSlug: string, brandId: string, _prev: ActionState) {
  const ctx = await requireTenant(orgSlug);
  return runAction("ads.meta_sync", async () => {
    const count = await requestMetaSync(ctx, brandId, getJobQueue());
    return `Sync queued for ${count} account${count === 1 ? "" : "s"}`;
  });
}

export async function setCapiAction(orgSlug: string, brandId: string, _prev: ActionState, form: FormData) {
  const ctx = await requireTenant(orgSlug);
  return runAction("ads.meta_capi", async () => {
    const enabled = form.get("enabled") === "on";
    await setConversionsApi(ctx, brandId, {
      enabled,
      pixelId: text(form, "pixelId"),
      testCode: text(form, "testCode"),
    });
    revalidatePath(metaPath(orgSlug, brandId));
    return enabled ? "Conversions API on" : "Conversions API off";
  });
}

export async function connectLeadPageAction(orgSlug: string, brandId: string, _prev: ActionState, form: FormData) {
  const ctx = await requireTenant(orgSlug);
  return runAction("ads.meta_lead_page", async () => {
    await connectLeadPage(ctx, brandId, text(form, "pageId"));
    revalidatePath(metaPath(orgSlug, brandId));
    return "Lead Ads from this page will arrive in Leads";
  });
}

export async function syncAudienceAction(orgSlug: string, brandId: string, _prev: ActionState) {
  const ctx = await requireTenant(orgSlug);
  return runAction("ads.meta_audience", async () => {
    await requestAudienceSync(ctx, brandId, getJobQueue());
    return "Audience sync queued";
  });
}

/** C2.6: the website audience of AI-assistant visitors who did not buy. */
export async function createAiVisitorAudienceAction(orgSlug: string, brandId: string, _prev: ActionState) {
  const ctx = await requireTenant(orgSlug);
  return runAction("ads.meta_ai_visitor_audience", async () => {
    const result = await createAiVisitorAudience(ctx, brandId);
    revalidatePath(metaPath(orgSlug, brandId));
    return result.created ? "Audience created in Meta" : "The audience already exists";
  });
}

export async function disconnectMetaAction(orgSlug: string, brandId: string, _prev: ActionState) {
  const ctx = await requireTenant(orgSlug);
  return runAction("ads.meta_disconnect", async () => {
    await disconnectMeta(ctx, brandId);
    revalidatePath(metaPath(orgSlug, brandId));
    return "Meta disconnected";
  });
}
