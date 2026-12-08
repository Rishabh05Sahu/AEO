"use server";

import {
  addWatchedPage,
  removeWatchedPage,
  requestBattlecard,
  requestFactExtraction,
  requestFeatureComparison,
  requestPageCheck,
  requestPricingExtraction,
  setWatchedPageActive,
} from "@acknowleg/domain/competitors";
import { revalidatePath } from "next/cache";
import { runAction } from "@/server/action-state";
import { getJobQueue } from "@/server/job-queue";
import { requireTenant } from "@/server/tenant";
import type { ActionState } from "@/shared/utilities/action-state";

const competitorsPath = (orgSlug: string, brandId: string) => `/o/${orgSlug}/brands/${brandId}/competitors`;

export async function watchPageAction(
  orgSlug: string,
  brandId: string,
  _prev: ActionState,
  form: FormData,
): Promise<ActionState> {
  const ctx = await requireTenant(orgSlug);
  return runAction("competitor.watch_page", async () => {
    await addWatchedPage(ctx, getJobQueue(), brandId, {
      competitorId: form.get("competitorId"),
      url: form.get("url"),
      kind: form.get("kind"),
    });
    revalidatePath(competitorsPath(orgSlug, brandId));
    return "Watching page; first check queued";
  });
}

export async function checkPageAction(
  orgSlug: string,
  brandId: string,
  pageId: string,
  _prev: ActionState,
): Promise<ActionState> {
  const ctx = await requireTenant(orgSlug);
  return runAction("competitor.check_page", async () => {
    await requestPageCheck(ctx, getJobQueue(), brandId, pageId);
    revalidatePath(competitorsPath(orgSlug, brandId));
    return "Check queued";
  });
}

export async function setPageActiveAction(
  orgSlug: string,
  brandId: string,
  pageId: string,
  isActive: boolean,
  _prev: ActionState,
): Promise<ActionState> {
  const ctx = await requireTenant(orgSlug);
  return runAction("competitor.page_active", async () => {
    await setWatchedPageActive(ctx, brandId, pageId, isActive);
    revalidatePath(competitorsPath(orgSlug, brandId));
    return isActive ? "Watching again" : "Paused";
  });
}

export async function removePageAction(
  orgSlug: string,
  brandId: string,
  pageId: string,
  _prev: ActionState,
): Promise<ActionState> {
  const ctx = await requireTenant(orgSlug);
  return runAction("competitor.remove_page", async () => {
    await removeWatchedPage(ctx, brandId, pageId);
    revalidatePath(competitorsPath(orgSlug, brandId));
    return "Page removed";
  });
}

export async function requestPricingAction(
  orgSlug: string,
  brandId: string,
  pageId: string,
  _prev: ActionState,
): Promise<ActionState> {
  const ctx = await requireTenant(orgSlug);
  return runAction("competitor.read_pricing", async () => {
    await requestPricingExtraction(ctx, getJobQueue(), brandId, pageId);
    revalidatePath(competitorsPath(orgSlug, brandId));
    return "Reading pricing…";
  });
}

export async function requestFactsAction(
  orgSlug: string,
  brandId: string,
  pageId: string,
  _prev: ActionState,
): Promise<ActionState> {
  const ctx = await requireTenant(orgSlug);
  return runAction("competitor.read_facts", async () => {
    await requestFactExtraction(ctx, getJobQueue(), brandId, pageId);
    revalidatePath(competitorsPath(orgSlug, brandId));
    return "Reading features…";
  });
}

export async function compareFeaturesAction(
  orgSlug: string,
  brandId: string,
  _prev: ActionState,
): Promise<ActionState> {
  const ctx = await requireTenant(orgSlug);
  return runAction("competitor.compare_features", async () => {
    await requestFeatureComparison(ctx, getJobQueue(), brandId);
    revalidatePath(competitorsPath(orgSlug, brandId));
    return "Comparing features…";
  });
}

export async function generateBattlecardAction(
  orgSlug: string,
  brandId: string,
  competitorId: string,
  _prev: ActionState,
): Promise<ActionState> {
  const ctx = await requireTenant(orgSlug);
  return runAction("competitor.battlecard", async () => {
    await requestBattlecard(ctx, getJobQueue(), brandId, competitorId);
    revalidatePath(`${competitorsPath(orgSlug, brandId)}/${competitorId}/battlecard`);
    return "Writing the battlecard…";
  });
}
