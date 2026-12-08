import { conflict, isUuid, notFound, validationFailed } from "@acknowleg/core";
import { withTenant } from "@acknowleg/db";
import { enqueueJob, type JobQueue } from "@acknowleg/jobs";
import { assertPermission, type TenantContext } from "@acknowleg/tenancy";
import { recordAudit } from "../audit";
import { parseInput } from "../shared/parse-input";
import { publishInputSchema, publishJob } from "./content.schema";
import { requireDocument } from "./document.service";

/**
 * Publishes the approved version, or republishes a version that was published before (rollback),
 * to a verified connection: as a WordPress draft, live, or scheduled (WordPress publishes it at
 * that time). One remote post per document and site; later publications update it.
 */
export async function requestPublication(
  ctx: TenantContext,
  queue: JobQueue,
  brandId: string,
  documentId: string,
  input: unknown,
) {
  assertPermission(ctx, "content:publish");
  const data = parseInput(publishInputSchema, input);
  const scheduledFor = data.scheduledFor ? new Date(data.scheduledFor) : null;
  if (data.mode === "schedule" && scheduledFor && scheduledFor.getTime() <= Date.now() + 60_000) {
    throw validationFailed("Schedule at least a minute in the future", { scheduledFor: ["Choose a future time"] });
  }
  const publication = await withTenant(ctx.organizationId, async (tx) => {
    const { document } = await requireDocument(tx, ctx, brandId, documentId);
    const connection = await tx.cmsConnection.findFirst({ where: { id: data.connectionId, brandId } });
    if (!connection) throw notFound("Connection");
    if (connection.status !== "ok" || !connection.secret) {
      throw validationFailed("This connection is not verified; check it first");
    }
    let versionId = document.approvedVersionId;
    // A rollback: any version published before may be published again, approved or not.
    const isApproved = document.status === "approved" && data.versionId === document.approvedVersionId;
    if (data.versionId && !isApproved) {
      const publishedBefore = isUuid(data.versionId)
        ? await tx.contentPublication.count({
            where: { documentId, versionId: data.versionId, status: "succeeded" },
          })
        : 0;
      if (!publishedBefore)
        throw validationFailed("Only the approved version or a previously published one can be published");
      versionId = data.versionId;
    } else if (document.status !== "approved" || !versionId) {
      throw validationFailed("Approve the document before publishing it");
    }
    const running = await tx.contentPublication.count({
      where: { documentId, connectionId: connection.id, status: { in: ["queued", "running"] } },
    });
    if (running) throw conflict("A publication to this site is already in progress");

    const created = await tx.contentPublication.create({
      data: {
        organizationId: ctx.organizationId,
        documentId,
        versionId,
        connectionId: connection.id,
        mode: data.mode,
        scheduledFor: data.mode === "schedule" ? scheduledFor : null,
        requestedById: ctx.userId,
      },
      include: { version: { select: { number: true } } },
    });
    await recordAudit(tx, ctx, {
      action: "content.publish_requested",
      targetType: "content_document",
      targetId: documentId,
      metadata: { version: created.version.number, mode: data.mode, siteUrl: connection.siteUrl },
    });
    return created;
  });
  await enqueueJob(
    queue,
    publishJob,
    { publicationId: publication.id },
    { organizationId: ctx.organizationId, createdById: ctx.userId, idempotencyKey: publication.id },
  );
  return publication;
}
