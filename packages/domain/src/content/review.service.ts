import { conflict, forbidden, isUuid, notFound, validationFailed } from "@acknowleg/core";
import { withTenant } from "@acknowleg/db";
import { assertPermission, type TenantContext } from "@acknowleg/tenancy";
import { recordAudit } from "../audit";
import { notifyMembers } from "../notifications";
import { parseInput } from "../shared/parse-input";
import { reviewDecisionSchema } from "./content.schema";
import { requireDocument } from "./document.service";

const link = (brandId: string, documentId: string) => `brands/${brandId}/content/${documentId}`;

/** CNT-40: asks for approval of the latest version. Approvers are alerted. */
export async function requestReview(ctx: TenantContext, brandId: string, documentId: string) {
  assertPermission(ctx, "content:write");
  return withTenant(ctx.organizationId, async (tx) => {
    const { document } = await requireDocument(tx, ctx, brandId, documentId);
    if (document.status !== "draft") throw conflict("This document is already in review or approved");
    const version = await tx.contentVersion.findFirst({ where: { documentId }, orderBy: { number: "desc" } });
    if (!version) throw validationFailed("Write or generate a draft first");
    const review = await tx.contentReview.create({
      data: {
        organizationId: ctx.organizationId,
        documentId,
        versionId: version.id,
        requestedById: ctx.userId,
      },
    });
    await tx.contentDocument.update({ where: { id: documentId }, data: { status: "in_review" } });
    await notifyMembers(
      tx,
      ctx.organizationId,
      {
        kind: "content.review_requested",
        title: `Review requested: ${document.title}`,
        body: `Version ${version.number} is waiting for approval.`,
        link: link(brandId, documentId),
        sourceId: review.id,
      },
      { brandId },
    );
    await recordAudit(tx, ctx, {
      action: "content.review_requested",
      targetType: "content_document",
      targetId: documentId,
      metadata: { version: version.number },
    });
    return review;
  });
}

/**
 * Approves the reviewed version (only it can be published) or sends the document back. Nobody
 * approves their own request except an owner, and that is recorded in the audit log.
 */
export async function decideReview(
  ctx: TenantContext,
  brandId: string,
  documentId: string,
  reviewId: string,
  input: unknown,
) {
  assertPermission(ctx, "content:approve");
  const { decision, comment } = parseInput(reviewDecisionSchema, input);
  return withTenant(ctx.organizationId, async (tx) => {
    const { document } = await requireDocument(tx, ctx, brandId, documentId);
    const review = isUuid(reviewId)
      ? await tx.contentReview.findFirst({ where: { id: reviewId, documentId }, include: { version: true } })
      : null;
    if (!review) throw notFound("Review");
    if (review.status !== "pending") throw conflict("This review has already been decided");
    const selfApproval = review.requestedById === ctx.userId;
    if (selfApproval && ctx.role !== "owner") throw forbidden("Someone else must review your request");

    await tx.contentReview.update({
      where: { id: review.id },
      data: { status: decision, decidedById: ctx.userId, comment: comment ?? null, decidedAt: new Date() },
    });
    await tx.contentDocument.update({
      where: { id: document.id },
      data: decision === "approved" ? { status: "approved", approvedVersionId: review.versionId } : { status: "draft" },
    });
    await notifyMembers(
      tx,
      ctx.organizationId,
      {
        kind: "content.review_decided",
        title: `${decision === "approved" ? "Approved" : "Changes requested"}: ${document.title}`,
        body: comment ? comment.slice(0, 280) : `Version ${review.version.number}.`,
        link: link(brandId, documentId),
        sourceId: review.id,
      },
      { brandId },
    );
    await recordAudit(tx, ctx, {
      action: decision === "approved" ? "content.approved" : "content.changes_requested",
      targetType: "content_document",
      targetId: document.id,
      metadata: { version: review.version.number, selfApproval },
    });
  });
}
