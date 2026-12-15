"use server";

import {
  createReportLink,
  revokeReportLink,
  setReportSchedule,
  updateReportBranding,
} from "@statwide/domain/client-reports";
import { revalidatePath } from "next/cache";
import { runAction } from "@/server/action-state";
import { requireTenant } from "@/server/tenant";
import type { ActionState } from "@/shared/utilities/action-state";

const settingsPath = (orgSlug: string, brandId: string) => `/o/${orgSlug}/brands/${brandId}/settings`;
const text = (form: FormData, key: string) => {
  const v = form.get(key);
  return typeof v === "string" ? v.trim() : "";
};

/** A17: creates a client report link; the full address is returned once in `value`. */
export async function createReportLinkAction(
  orgSlug: string,
  brandId: string,
  _prev: ActionState,
  form: FormData,
): Promise<ActionState> {
  const ctx = await requireTenant(orgSlug);
  let url = "";
  const state = await runAction("report.link_create", async () => {
    const link = await createReportLink(ctx, brandId, {
      name: text(form, "name"),
      includeRevenue: form.get("includeRevenue") === "on",
      expiresInDays: text(form, "expiresInDays") || undefined,
    });
    url = `${(process.env.APP_URL ?? "").replace(/\/$/, "")}/r/${link.token}`;
    revalidatePath(settingsPath(orgSlug, brandId));
    return "Link created. Copy it now: it will not be shown again.";
  });
  return state.status === "success" ? { ...state, value: url } : state;
}

export async function revokeReportLinkAction(orgSlug: string, brandId: string, linkId: string, _prev: ActionState) {
  const ctx = await requireTenant(orgSlug);
  return runAction("report.link_revoke", async () => {
    await revokeReportLink(ctx, linkId);
    revalidatePath(settingsPath(orgSlug, brandId));
    return "Link revoked";
  });
}

/** A16: weekly or monthly emails of a report link to client recipients, or off. */
export async function setReportScheduleAction(
  orgSlug: string,
  brandId: string,
  linkId: string,
  _prev: ActionState,
  form: FormData,
): Promise<ActionState> {
  const ctx = await requireTenant(orgSlug);
  return runAction("report.schedule", async () => {
    const frequency = text(form, "frequency");
    await setReportSchedule(
      ctx,
      linkId,
      frequency === "off" ? { frequency } : { frequency, recipients: text(form, "recipients") },
    );
    revalidatePath(settingsPath(orgSlug, brandId));
    return frequency === "off" ? "Emails turned off" : "Emails scheduled";
  });
}

export async function updateReportBrandingAction(orgSlug: string, _prev: ActionState, form: FormData) {
  const ctx = await requireTenant(orgSlug);
  return runAction("report.branding", async () => {
    await updateReportBranding(ctx, {
      name: text(form, "name"),
      color: text(form, "color"),
      logoUrl: text(form, "logoUrl"),
    });
    revalidatePath(`/o/${orgSlug}/settings/organization`);
    return "Report branding saved";
  });
}
