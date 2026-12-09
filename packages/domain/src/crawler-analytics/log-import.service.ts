import { randomUUID } from "node:crypto";
import { conflict, isUuid, notFound, validationFailed } from "@statwide/core";
import { withTenant } from "@statwide/db";
import { enqueueJob, type JobQueue } from "@statwide/jobs";
import { getStorage, tenantKey } from "@statwide/storage";
import { assertPermission, type TenantContext } from "@statwide/tenancy";
import { recordAudit } from "../audit";
import { requireBrand } from "../brands/brand.service";
import { processLogJob } from "./process-log.schema";

/**
 * Upload limit. Matches the proxy's default 10 MB request buffer (next.config); gzip-compressed
 * logs (.gz) hold roughly ten times more.
 */
export const MAX_LOG_BYTES = 10 * 1024 * 1024;
const MAX_IMPORTS_PER_BRAND = 100;

export interface UploadedLog {
  fileName: string;
  bytes: Uint8Array;
}

/** Stores an uploaded access log and queues its processing. The file is deleted after processing. */
export async function createLogImport(ctx: TenantContext, queue: JobQueue, brandId: string, file: UploadedLog) {
  assertPermission(ctx, "brand:write");
  if (file.bytes.length === 0) throw validationFailed("The file is empty");
  if (file.bytes.length > MAX_LOG_BYTES)
    throw validationFailed("The file is larger than 10 MB; compress it (.gz) or split it");
  const fileName = file.fileName.replace(/[^\w.\- ]/g, "_").slice(0, 120) || "access.log";
  const id = randomUUID();
  const storageKey = tenantKey(ctx.organizationId, "logs", id);

  await withTenant(ctx.organizationId, async (tx) => {
    await requireBrand(tx, ctx, brandId);
    if ((await tx.logImport.count({ where: { brandId, drainId: null } })) >= MAX_IMPORTS_PER_BRAND) {
      throw conflict(`This brand already has ${MAX_IMPORTS_PER_BRAND} log uploads; delete old ones first`);
    }
  });
  await getStorage().put(storageKey, file.bytes, "application/octet-stream");
  const record = await withTenant(ctx.organizationId, async (tx) => {
    const created = await tx.logImport.create({
      data: {
        id,
        organizationId: ctx.organizationId,
        brandId,
        fileName,
        sizeBytes: file.bytes.length,
        status: "queued",
        storageKey,
        createdById: ctx.userId,
      },
    });
    await recordAudit(tx, ctx, {
      action: "website.log_uploaded",
      targetType: "log_import",
      targetId: id,
      metadata: { fileName, sizeBytes: file.bytes.length },
    });
    return created;
  });
  await enqueueJob(
    queue,
    processLogJob,
    { importId: id },
    { organizationId: ctx.organizationId, createdById: ctx.userId, idempotencyKey: id },
  );
  return record;
}

/** Deletes an upload and every aggregate derived from it. */
export async function deleteLogImport(ctx: TenantContext, brandId: string, importId: string) {
  assertPermission(ctx, "brand:write");
  const storageKey = await withTenant(ctx.organizationId, async (tx) => {
    await requireBrand(tx, ctx, brandId);
    const record = isUuid(importId) ? await tx.logImport.findFirst({ where: { id: importId, brandId } }) : null;
    if (!record) throw notFound("Log upload");
    await tx.logImport.delete({ where: { id: record.id } });
    await recordAudit(tx, ctx, {
      action: "website.log_deleted",
      targetType: "log_import",
      targetId: record.id,
      metadata: { fileName: record.fileName },
    });
    return record.storageKey;
  });
  if (storageKey) await getStorage().delete(storageKey);
}
