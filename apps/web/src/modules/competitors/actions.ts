"use server";

import { createCompetitor, deleteCompetitor } from "@acknowleg/domain/competitors";
import { revalidatePath } from "next/cache";
import { runAction } from "@/server/action-state";
import { requireTenant } from "@/server/tenant";
import type { ActionState } from "@/shared/utilities/action-state";

const brandPath = (orgSlug: string, brandId: string) => `/o/${orgSlug}/brands/${brandId}`;

export async function createCompetitorAction(
  orgSlug: string,
  brandId: string,
  _prev: ActionState,
  form: FormData,
): Promise<ActionState> {
  const ctx = await requireTenant(orgSlug);
  return runAction("competitor.create", async () => {
    await createCompetitor(ctx, brandId, {
      name: form.get("name"),
      domain: form.get("domain") ?? undefined,
      aliases: form.get("aliases") ?? undefined,
    });
    revalidatePath(brandPath(orgSlug, brandId), "layout");
    return "Competitor added";
  });
}

export async function deleteCompetitorAction(
  orgSlug: string,
  brandId: string,
  competitorId: string,
  _prev: ActionState,
): Promise<ActionState> {
  const ctx = await requireTenant(orgSlug);
  return runAction("competitor.delete", async () => {
    await deleteCompetitor(ctx, competitorId);
    revalidatePath(brandPath(orgSlug, brandId), "layout");
    return "Competitor removed";
  });
}
