"use server";

import { deleteLead, updateLeadStatus } from "@acknowleg/domain/leads";
import { revalidatePath } from "next/cache";
import { runAction } from "@/server/action-state";
import { getJobQueue } from "@/server/job-queue";
import { requireTenant } from "@/server/tenant";
import type { ActionState } from "@/shared/utilities/action-state";

const leadsPath = (orgSlug: string, brandId: string) => `/o/${orgSlug}/brands/${brandId}/revenue/leads`;

export async function updateLeadStatusAction(
  orgSlug: string,
  brandId: string,
  leadId: string,
  _prev: ActionState,
  form: FormData,
): Promise<ActionState> {
  const ctx = await requireTenant(orgSlug);
  return runAction("lead.status", async () => {
    await updateLeadStatus(ctx, leadId, form.get("status"), getJobQueue());
    revalidatePath(leadsPath(orgSlug, brandId));
    return "Lead updated";
  });
}

export async function deleteLeadAction(
  orgSlug: string,
  brandId: string,
  leadId: string,
  _prev: ActionState,
): Promise<ActionState> {
  const ctx = await requireTenant(orgSlug);
  return runAction("lead.delete", async () => {
    await deleteLead(ctx, leadId);
    revalidatePath(leadsPath(orgSlug, brandId));
    return "Lead deleted";
  });
}
