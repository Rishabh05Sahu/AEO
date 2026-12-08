"use server";

import { validationFailed } from "@acknowleg/core";
import {
  decideVariant,
  deleteManualAd,
  MAX_SCREENSHOT_BYTES,
  requestAdSync,
  requestCreatives,
  saveAdSource,
  saveManualAd,
} from "@acknowleg/domain/ads";
import type { Route } from "next";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { runAction } from "@/server/action-state";
import { getJobQueue } from "@/server/job-queue";
import { requireTenant } from "@/server/tenant";
import type { ActionState } from "@/shared/utilities/action-state";

const competitorPath = (orgSlug: string, brandId: string, competitorId: string) =>
  `/o/${orgSlug}/brands/${brandId}/ads/competitors/${competitorId}`;
const creativesPath = (orgSlug: string, brandId: string) => `/o/${orgSlug}/brands/${brandId}/ads/creatives`;

export async function saveAdSourceAction(
  orgSlug: string,
  brandId: string,
  competitorId: string,
  _prev: ActionState,
  form: FormData,
) {
  const ctx = await requireTenant(orgSlug);
  return runAction("ads.competitor_source", async () => {
    await saveAdSource(ctx, getJobQueue(), brandId, competitorId, {
      pageIds: form.get("pageIds"),
      countries: form.getAll("countries"),
    });
    revalidatePath(competitorPath(orgSlug, brandId, competitorId));
    return "Saved; collecting ads now";
  });
}

export async function syncAdsAction(orgSlug: string, brandId: string, competitorId: string, _prev: ActionState) {
  const ctx = await requireTenant(orgSlug);
  return runAction("ads.competitor_sync", async () => {
    await requestAdSync(ctx, getJobQueue(), brandId, competitorId);
    revalidatePath(competitorPath(orgSlug, brandId, competitorId));
    return "Collecting ads…";
  });
}

export async function saveManualAdAction(
  orgSlug: string,
  brandId: string,
  competitorId: string,
  _prev: ActionState,
  form: FormData,
) {
  const ctx = await requireTenant(orgSlug);
  return runAction("ads.competitor_ad_saved", async () => {
    const file = form.get("screenshot");
    let screenshot: Uint8Array | null = null;
    if (file instanceof File && file.size > 0) {
      if (file.size > MAX_SCREENSHOT_BYTES) throw validationFailed("The screenshot is larger than 5 MB");
      screenshot = new Uint8Array(await file.arrayBuffer());
    }
    await saveManualAd(
      ctx,
      brandId,
      competitorId,
      {
        platform: form.get("platform"),
        country: form.get("country") ?? "",
        headline: form.get("headline") ?? "",
        body: form.get("body") ?? "",
        linkUrl: form.get("linkUrl") ?? "",
        notes: form.get("notes") ?? "",
      },
      screenshot,
    );
    revalidatePath(competitorPath(orgSlug, brandId, competitorId));
    return "Ad saved";
  });
}

export async function deleteManualAdAction(
  orgSlug: string,
  brandId: string,
  competitorId: string,
  adId: string,
  _prev: ActionState,
) {
  const ctx = await requireTenant(orgSlug);
  return runAction("ads.competitor_ad_deleted", async () => {
    await deleteManualAd(ctx, brandId, adId);
    revalidatePath(competitorPath(orgSlug, brandId, competitorId));
    return "Ad removed";
  });
}

export async function requestCreativesAction(orgSlug: string, brandId: string, _prev: ActionState, form: FormData) {
  const ctx = await requireTenant(orgSlug);
  let id = "";
  const state = await runAction("ads.creatives_requested", async () => {
    id = (
      await requestCreatives(ctx, getJobQueue(), brandId, {
        platform: form.get("platform"),
        objective: form.get("objective"),
        audience: form.get("audience"),
        offer: form.get("offer") ?? "",
        tone: form.get("tone") ?? "",
        landingUrl: form.get("landingUrl") ?? "",
        competitorAdIds: form.getAll("competitorAdIds"),
      })
    ).id;
    return "Writing drafts…";
  });
  if (state.status === "success") redirect(`${creativesPath(orgSlug, brandId)}/${id}` as Route);
  return state;
}

export async function decideVariantAction(
  orgSlug: string,
  brandId: string,
  setId: string,
  variantId: string,
  decision: "approved" | "rejected",
  _prev: ActionState,
) {
  const ctx = await requireTenant(orgSlug);
  return runAction("ads.creative_decision", async () => {
    await decideVariant(ctx, brandId, variantId, { decision });
    revalidatePath(`${creativesPath(orgSlug, brandId)}/${setId}`);
    return decision === "approved" ? "Approved" : "Rejected";
  });
}
