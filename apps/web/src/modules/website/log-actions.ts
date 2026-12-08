"use server";

import { validationFailed } from "@acknowleg/core";
import { createLogImport, deleteLogImport, MAX_LOG_BYTES } from "@acknowleg/domain/crawler-analytics";
import { revalidatePath } from "next/cache";
import { runAction } from "@/server/action-state";
import { getJobQueue } from "@/server/job-queue";
import { requireTenant } from "@/server/tenant";
import type { ActionState } from "@/shared/utilities/action-state";

const websitePath = (orgSlug: string, brandId: string) => `/o/${orgSlug}/brands/${brandId}/website`;

export async function uploadLogAction(
  orgSlug: string,
  brandId: string,
  _prev: ActionState,
  form: FormData,
): Promise<ActionState> {
  const ctx = await requireTenant(orgSlug);
  return runAction("website.log_upload", async () => {
    const file = form.get("file");
    if (!(file instanceof File) || file.size === 0) throw validationFailed("Choose a log file to upload");
    if (file.size > MAX_LOG_BYTES)
      throw validationFailed("The file is larger than 10 MB; compress it (.gz) or split it");
    const bytes = new Uint8Array(await file.arrayBuffer());
    await createLogImport(ctx, getJobQueue(), brandId, { fileName: file.name, bytes });
    revalidatePath(websitePath(orgSlug, brandId));
    return "Log uploaded; processing…";
  });
}

export async function deleteLogAction(
  orgSlug: string,
  brandId: string,
  importId: string,
  _prev: ActionState,
): Promise<ActionState> {
  const ctx = await requireTenant(orgSlug);
  return runAction("website.log_delete", async () => {
    await deleteLogImport(ctx, brandId, importId);
    revalidatePath(websitePath(orgSlug, brandId));
    return "Upload deleted";
  });
}
