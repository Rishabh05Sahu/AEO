"use server";

import {
  assignLead,
  deleteLead,
  updateFollowUpSettings,
  updateLeadRouting,
  updateLeadStatus,
} from "@statwide/domain/leads";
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

export async function updateFollowUpAction(
  orgSlug: string,
  brandId: string,
  _prev: ActionState,
  form: FormData,
): Promise<ActionState> {
  const ctx = await requireTenant(orgSlug);
  const text = (key: string) => {
    const v = form.get(key);
    return typeof v === "string" ? v : "";
  };
  return runAction("lead.follow_up_settings", async () => {
    const enabled = form.get("enabled") === "on";
    await updateFollowUpSettings(ctx, brandId, {
      enabled,
      subject: text("subject"),
      body: text("body"),
      replyTo: text("replyTo").trim(),
      whatsappTemplate: text("whatsappTemplate").trim(),
      whatsappLanguage: text("whatsappLanguage").trim(),
    });
    revalidatePath(leadsPath(orgSlug, brandId));
    return enabled ? "Follow-up email on" : "Follow-up email saved (off)";
  });
}

export async function assignLeadAction(
  orgSlug: string,
  brandId: string,
  leadId: string,
  _prev: ActionState,
  form: FormData,
): Promise<ActionState> {
  const ctx = await requireTenant(orgSlug);
  return runAction("lead.assign", async () => {
    const userId = form.get("userId");
    await assignLead(ctx, leadId, typeof userId === "string" ? userId : "");
    revalidatePath(leadsPath(orgSlug, brandId));
    return "Owner saved";
  });
}

export async function updateRoutingAction(
  orgSlug: string,
  brandId: string,
  _prev: ActionState,
  form: FormData,
): Promise<ActionState> {
  const ctx = await requireTenant(orgSlug);
  return runAction("lead.routing", async () => {
    const enabled = form.get("enabled") === "on";
    const userIds = form.getAll("userIds").filter((v): v is string => typeof v === "string");
    await updateLeadRouting(ctx, brandId, { enabled, userIds });
    revalidatePath(leadsPath(orgSlug, brandId));
    return enabled ? "Lead routing on" : "Lead routing off";
  });
}
