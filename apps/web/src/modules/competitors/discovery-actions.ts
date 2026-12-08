"use server";

import {
  dismissSuggestedCompetitor,
  requestCompetitorDiscovery,
  trackSuggestedCompetitor,
} from "@acknowleg/domain/competitors";
import { revalidatePath } from "next/cache";
import { runAction } from "@/server/action-state";
import { getJobQueue } from "@/server/job-queue";
import { requireTenant } from "@/server/tenant";
import type { ActionState } from "@/shared/utilities/action-state";

const competitorsPath = (orgSlug: string, brandId: string) => `/o/${orgSlug}/brands/${brandId}/competitors`;

export async function discoverCompetitorsAction(
  orgSlug: string,
  brandId: string,
  _prev: ActionState,
): Promise<ActionState> {
  const ctx = await requireTenant(orgSlug);
  return runAction("competitor.discover", async () => {
    await requestCompetitorDiscovery(ctx, getJobQueue(), brandId);
    revalidatePath(competitorsPath(orgSlug, brandId));
    return "Scanning answers…";
  });
}

export async function trackSuggestionAction(
  orgSlug: string,
  brandId: string,
  key: string,
  name: string,
  _prev: ActionState,
): Promise<ActionState> {
  const ctx = await requireTenant(orgSlug);
  return runAction("competitor.track_suggestion", async () => {
    await trackSuggestedCompetitor(ctx, brandId, { key, name });
    revalidatePath(competitorsPath(orgSlug, brandId));
    return `Tracking ${name}`;
  });
}

export async function dismissSuggestionAction(
  orgSlug: string,
  brandId: string,
  key: string,
  name: string,
  _prev: ActionState,
): Promise<ActionState> {
  const ctx = await requireTenant(orgSlug);
  return runAction("competitor.dismiss_suggestion", async () => {
    await dismissSuggestedCompetitor(ctx, brandId, { key, name });
    revalidatePath(competitorsPath(orgSlug, brandId));
    return `${name} dismissed`;
  });
}
