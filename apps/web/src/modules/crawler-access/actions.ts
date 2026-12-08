"use server";

import { requestCrawlerAccessCheck } from "@acknowleg/domain/crawler-access";
import { revalidatePath } from "next/cache";
import { runAction } from "@/server/action-state";
import { getJobQueue } from "@/server/job-queue";
import { requireTenant } from "@/server/tenant";
import type { ActionState } from "@/shared/utilities/action-state";

export async function runCrawlerAccessCheckAction(
  orgSlug: string,
  brandId: string,
  _prev: ActionState,
): Promise<ActionState> {
  const ctx = await requireTenant(orgSlug);
  return runAction("crawler_access.run", async () => {
    await requestCrawlerAccessCheck(ctx, getJobQueue(), brandId);
    revalidatePath(`/o/${orgSlug}/brands/${brandId}`);
    return "Check queued";
  });
}
