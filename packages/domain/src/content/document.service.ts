import { getContentWriter } from "@acknowleg/answer-engines";
import { conflict, isUuid, notFound, validationFailed } from "@acknowleg/core";
import { withTenant, type Tx } from "@acknowleg/db";
import { enqueueJob, type JobQueue } from "@acknowleg/jobs";
import { assertPermission, type TenantContext } from "@acknowleg/tenancy";
import { recordAudit } from "../audit";
import { requireBrand } from "../brands/brand.service";
import { parseInput } from "../shared/parse-input";
import { briefInputSchema, generateDraftJob, versionInputSchema } from "./content.schema";
import { createVersion } from "./versions";

const DEDUPE_WINDOW_MS = 60_000;

export async function requireDocument(tx: Tx, ctx: TenantContext, brandId: string, documentId: string) {
  const brand = await requireBrand(tx, ctx, brandId);
  const document = isUuid(documentId)
    ? await tx.contentDocument.findFirst({ where: { id: documentId, brandId } })
    : null;
  if (!document) throw notFound("Document");
  return { brand, document };
}

/** CNT-07: creates a brief. Target prompts and the competitor must belong to the brand. */
export async function createDocument(ctx: TenantContext, brandId: string, input: unknown) {
  assertPermission(ctx, "content:write");
  const brief = parseInput(briefInputSchema, input);
  return withTenant(ctx.organizationId, async (tx) => {
    await requireBrand(tx, ctx, brandId);
    const prompts = await tx.prompt.count({ where: { id: { in: brief.promptIds }, brandId } });
    if (prompts !== brief.promptIds.length) throw validationFailed("Unknown prompt in the brief");
    const competitorId = brief.type === "comparison" ? (brief.competitorId ?? null) : null;
    if (competitorId && !(await tx.competitor.findFirst({ where: { id: competitorId, brandId } }))) {
      throw validationFailed("Unknown competitor");
    }
    const document = await tx.contentDocument.create({
      data: {
        organizationId: ctx.organizationId,
        brandId,
        competitorId,
        type: brief.type,
        title: brief.title,
        brief: {
          audience: brief.audience ?? null,
          promptIds: brief.promptIds,
          questions: brief.questions,
          outline: brief.outline,
        },
        createdById: ctx.userId,
      },
    });
    await recordAudit(tx, ctx, {
      action: "content.document_created",
      targetType: "content_document",
      targetId: document.id,
      metadata: { type: document.type },
    });
    return document;
  });
}

/** Saves the editor's text as a new version. Editing reopens an approved or in-review document. */
export async function saveVersion(ctx: TenantContext, brandId: string, documentId: string, input: unknown) {
  assertPermission(ctx, "content:write");
  const data = parseInput(versionInputSchema, input);
  return withTenant(ctx.organizationId, async (tx) => {
    const { brand, document } = await requireDocument(tx, ctx, brandId, documentId);
    const version = await createVersion(tx, {
      organizationId: ctx.organizationId,
      document,
      brandDomain: brand.domain,
      body: data.body,
      metaDescription: data.metaDescription,
      origin: "edited",
      createdById: ctx.userId,
    });
    await reopenForEditing(tx, document.id, document.status);
    return version;
  });
}

/** Copies an earlier version into a new one (history is never rewritten). */
export async function restoreVersion(ctx: TenantContext, brandId: string, documentId: string, versionId: string) {
  assertPermission(ctx, "content:write");
  return withTenant(ctx.organizationId, async (tx) => {
    const { brand, document } = await requireDocument(tx, ctx, brandId, documentId);
    const source = isUuid(versionId)
      ? await tx.contentVersion.findFirst({ where: { id: versionId, documentId } })
      : null;
    if (!source) throw notFound("Version");
    const version = await createVersion(tx, {
      organizationId: ctx.organizationId,
      document,
      brandDomain: brand.domain,
      body: source.body,
      metaDescription: source.metaDescription,
      origin: "restored",
      createdById: ctx.userId,
    });
    await reopenForEditing(tx, document.id, document.status);
    await recordAudit(tx, ctx, {
      action: "content.version_restored",
      targetType: "content_document",
      targetId: document.id,
      metadata: { from: source.number, to: version.number },
    });
    return version;
  });
}

async function reopenForEditing(tx: Tx, documentId: string, status: string) {
  if (status === "draft") return;
  await tx.contentReview.updateMany({ where: { documentId, status: "pending" }, data: { status: "cancelled" } });
  await tx.contentDocument.update({ where: { id: documentId }, data: { status: "draft" } });
}

/** Queues a draft written from the brief and the brand's evidence (metered, one model call). */
export async function requestDraft(ctx: TenantContext, queue: JobQueue, brandId: string, documentId: string) {
  assertPermission(ctx, "content:write");
  if (!getContentWriter()) throw validationFailed("No AI model is configured to write drafts");
  const document = await withTenant(ctx.organizationId, async (tx) => {
    const found = (await requireDocument(tx, ctx, brandId, documentId)).document;
    if (found.generationStatus === "queued" || found.generationStatus === "running") {
      throw conflict("A draft is already being written");
    }
    return tx.contentDocument.update({
      where: { id: found.id },
      data: { generationStatus: "queued", generationError: null },
    });
  });
  const bucket = Math.floor(Date.now() / DEDUPE_WINDOW_MS);
  const { jobRun } = await enqueueJob(
    queue,
    generateDraftJob,
    { documentId: document.id, requestedById: ctx.userId },
    { organizationId: ctx.organizationId, createdById: ctx.userId, idempotencyKey: `${document.id}:${bucket}` },
  );
  return jobRun;
}

/** Deletes a document that was never published (published ones keep their history). */
export async function deleteDocument(ctx: TenantContext, brandId: string, documentId: string) {
  assertPermission(ctx, "content:write");
  await withTenant(ctx.organizationId, async (tx) => {
    const { document } = await requireDocument(tx, ctx, brandId, documentId);
    if (await tx.contentPublication.count({ where: { documentId, status: "succeeded" } })) {
      throw conflict("This document has been published; it cannot be deleted");
    }
    await tx.contentPublication.deleteMany({ where: { documentId } });
    await tx.contentDocument.delete({ where: { id: document.id } });
    await recordAudit(tx, ctx, {
      action: "content.document_deleted",
      targetType: "content_document",
      targetId: document.id,
    });
  });
}
