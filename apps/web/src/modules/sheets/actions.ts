"use server";

import { addColumn, cancelColumnRun, createSheet, importRows, startColumnRun } from "@acknowleg/domain/sheets";
import type { Route } from "next";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { runAction } from "@/server/action-state";
import { getJobQueue } from "@/server/job-queue";
import { requireTenant } from "@/server/tenant";
import type { ActionState } from "@/shared/utilities/action-state";

const sheetsPath = (orgSlug: string, brandId: string) => `/o/${orgSlug}/brands/${brandId}/sheets`;
const text = (form: FormData, key: string) => {
  const value = form.get(key);
  return typeof value === "string" ? value : "";
};

export async function createSheetAction(orgSlug: string, brandId: string, _prev: ActionState, form: FormData) {
  const ctx = await requireTenant(orgSlug);
  let id = "";
  const state = await runAction("sheets.create", async () => {
    id = (await createSheet(ctx, brandId, { name: form.get("name"), template: text(form, "template") || undefined }))
      .id;
    return "Sheet created";
  });
  if (state.status === "success") redirect(`${sheetsPath(orgSlug, brandId)}/${id}` as Route);
  return state;
}

export async function importRowsAction(
  orgSlug: string,
  brandId: string,
  sheetId: string,
  _prev: ActionState,
  form: FormData,
) {
  const ctx = await requireTenant(orgSlug);
  return runAction("sheets.import", async () => {
    const { added } = await importRows(ctx, brandId, sheetId, text(form, "rows"));
    revalidatePath(`${sheetsPath(orgSlug, brandId)}/${sheetId}`);
    return `Added ${added} rows`;
  });
}

export async function addColumnAction(
  orgSlug: string,
  brandId: string,
  sheetId: string,
  _prev: ActionState,
  form: FormData,
) {
  const ctx = await requireTenant(orgSlug);
  return runAction("sheets.add_column", async () => {
    const kind = text(form, "kind");
    await addColumn(ctx, brandId, sheetId, {
      kind,
      name: form.get("name"),
      ...(kind === "ai"
        ? { instruction: form.get("instruction"), inputKeys: form.getAll("inputKeys"), skillId: text(form, "skillId") }
        : {}),
    });
    revalidatePath(`${sheetsPath(orgSlug, brandId)}/${sheetId}`);
    return "Column added";
  });
}

export async function runColumnAction(
  orgSlug: string,
  brandId: string,
  sheetId: string,
  columnId: string,
  _prev: ActionState,
) {
  const ctx = await requireTenant(orgSlug);
  return runAction("sheets.run", async () => {
    const run = await startColumnRun(ctx, getJobQueue(), brandId, sheetId, columnId);
    revalidatePath(`${sheetsPath(orgSlug, brandId)}/${sheetId}`);
    return `Computing ${run.total} rows…`;
  });
}

export async function cancelRunAction(
  orgSlug: string,
  brandId: string,
  sheetId: string,
  runId: string,
  _prev: ActionState,
) {
  const ctx = await requireTenant(orgSlug);
  return runAction("sheets.cancel", async () => {
    await cancelColumnRun(ctx, brandId, sheetId, runId);
    revalidatePath(`${sheetsPath(orgSlug, brandId)}/${sheetId}`);
    return "Run cancelled";
  });
}
