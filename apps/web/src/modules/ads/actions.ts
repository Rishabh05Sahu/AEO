"use server";

import { validationFailed } from "@acknowleg/core";
import { createAdAccount, decideBudgetChange, importAdReport, requestBudgetChange } from "@acknowleg/domain/ads";
import type { Route } from "next";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { runAction } from "@/server/action-state";
import { getJobQueue } from "@/server/job-queue";
import { requireTenant } from "@/server/tenant";
import type { ActionState } from "@/shared/utilities/action-state";

const MAX_REPORT_BYTES = 10 * 1024 * 1024;
const adsPath = (orgSlug: string, brandId: string) => `/o/${orgSlug}/brands/${brandId}/ads`;

export async function createAccountAction(orgSlug: string, brandId: string, _prev: ActionState, form: FormData) {
  const ctx = await requireTenant(orgSlug);
  let id = "";
  const state = await runAction("ads.account", async () => {
    id = (
      await createAdAccount(ctx, brandId, {
        platform: form.get("platform"),
        name: form.get("name"),
        currency: form.get("currency"),
      })
    ).id;
    return "Account added";
  });
  if (state.status === "success") redirect(`${adsPath(orgSlug, brandId)}?account=${id}` as Route);
  return state;
}

export async function importReportAction(
  orgSlug: string,
  brandId: string,
  accountId: string,
  _prev: ActionState,
  form: FormData,
) {
  const ctx = await requireTenant(orgSlug);
  return runAction("ads.import", async () => {
    const file = form.get("file");
    if (!(file instanceof File) || file.size === 0) throw validationFailed("Choose a CSV report to upload");
    if (file.size > MAX_REPORT_BYTES)
      throw validationFailed("The report is larger than 10 MB; export a shorter date range");
    const result = await importAdReport(ctx, brandId, accountId, { filename: file.name, text: await file.text() });
    revalidatePath(adsPath(orgSlug, brandId));
    return `Imported ${result.rows} rows for ${result.campaigns} campaigns${result.problems.length ? `; skipped: ${result.problems.join("; ")}` : ""}`;
  });
}

export async function requestChangeAction(
  orgSlug: string,
  brandId: string,
  accountId: string,
  _prev: ActionState,
  form: FormData,
) {
  const ctx = await requireTenant(orgSlug);
  return runAction("ads.change_request", async () => {
    await requestBudgetChange(ctx, brandId, accountId, {
      campaign: form.get("campaign"),
      currentDailyBudget: form.get("currentDailyBudget"),
      proposedDailyBudget: form.get("proposedDailyBudget"),
      reason: form.get("reason"),
    });
    revalidatePath(adsPath(orgSlug, brandId));
    return "Change proposed; waiting for approval";
  });
}

export async function decideChangeAction(
  orgSlug: string,
  brandId: string,
  changeId: string,
  decision: "approved" | "rejected",
  _prev: ActionState,
) {
  const ctx = await requireTenant(orgSlug);
  return runAction("ads.change_decision", async () => {
    await decideBudgetChange(ctx, getJobQueue(), brandId, changeId, { decision });
    revalidatePath(adsPath(orgSlug, brandId));
    return decision === "approved" ? "Approved; applying…" : "Rejected";
  });
}
