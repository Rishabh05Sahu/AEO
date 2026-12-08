"use server";

import { validationFailed } from "@acknowleg/core";
import {
  createTrackingSite,
  importContacts,
  importDeals,
  requestAttribution,
  updateTrackingSite,
} from "@acknowleg/domain/revenue";
import { revalidatePath } from "next/cache";
import { runAction } from "@/server/action-state";
import { getJobQueue } from "@/server/job-queue";
import { requireTenant } from "@/server/tenant";
import type { ActionState } from "@/shared/utilities/action-state";

const MAX_EXPORT_BYTES = 10 * 1024 * 1024;
const revenuePath = (orgSlug: string, brandId: string) => `/o/${orgSlug}/brands/${brandId}/revenue`;

async function readExport(form: FormData) {
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) throw validationFailed("Choose a CSV export to upload");
  if (file.size > MAX_EXPORT_BYTES) throw validationFailed("The export is larger than 10 MB; split it");
  return { filename: file.name, text: await file.text() };
}

export async function createSiteAction(orgSlug: string, brandId: string, _prev: ActionState, form: FormData) {
  const ctx = await requireTenant(orgSlug);
  return runAction("revenue.site_create", async () => {
    await createTrackingSite(ctx, brandId, {
      allowedHosts: form.get("allowedHosts"),
      lookbackDays: form.get("lookbackDays"),
    });
    revalidatePath(revenuePath(orgSlug, brandId));
    return "Tracking is set up; add the script to your site";
  });
}

export async function updateSiteAction(orgSlug: string, brandId: string, _prev: ActionState, form: FormData) {
  const ctx = await requireTenant(orgSlug);
  return runAction("revenue.site_update", async () => {
    await updateTrackingSite(ctx, brandId, {
      allowedHosts: form.get("allowedHosts"),
      lookbackDays: form.get("lookbackDays"),
    });
    await requestAttribution(ctx, getJobQueue(), brandId);
    revalidatePath(revenuePath(orgSlug, brandId));
    return "Saved; attribution is being recalculated";
  });
}

export async function importContactsAction(orgSlug: string, brandId: string, _prev: ActionState, form: FormData) {
  const ctx = await requireTenant(orgSlug);
  return runAction("revenue.contacts_import", async () => {
    const result = await importContacts(ctx, getJobQueue(), brandId, await readExport(form));
    revalidatePath(revenuePath(orgSlug, brandId));
    return `Imported ${result.contacts} contacts${result.problems.length ? `; skipped: ${result.problems.join("; ")}` : ""}`;
  });
}

export async function importDealsAction(orgSlug: string, brandId: string, _prev: ActionState, form: FormData) {
  const ctx = await requireTenant(orgSlug);
  return runAction("revenue.deals_import", async () => {
    const currency = form.get("defaultCurrency");
    const result = await importDeals(ctx, getJobQueue(), brandId, {
      ...(await readExport(form)),
      defaultCurrency: typeof currency === "string" ? currency : "",
    });
    revalidatePath(revenuePath(orgSlug, brandId));
    return `Imported ${result.deals} deals${result.problems.length ? `; skipped: ${result.problems.join("; ")}` : ""}`;
  });
}

export async function recalculateAction(orgSlug: string, brandId: string, _prev: ActionState) {
  const ctx = await requireTenant(orgSlug);
  return runAction("revenue.recalculate", async () => {
    await requestAttribution(ctx, getJobQueue(), brandId);
    revalidatePath(revenuePath(orgSlug, brandId));
    return "Recalculating attribution…";
  });
}
