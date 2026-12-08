import { withTenant } from "@acknowleg/db";
import { NonRetryableJobError, registerJob } from "@acknowleg/jobs";
import { notifyMembers } from "../notifications";
import { isRetryable, publisherFor, type PublishedPost, type PublishFields } from "./cms/publishers";
import { publishJob } from "./content.schema";
import { markdownToHtml } from "./markdown";

/**
 * Publishes one version to WordPress, idempotently:
 * 1. The post this document already has on the site (from an earlier publication) is updated;
 *    if it was deleted there, a new one is created.
 * 2. Otherwise a retry first looks for a post with this title modified since the publication
 *    started (created by an attempt that crashed before recording it) and updates that.
 * 3. Otherwise a post is created. The result (post id, URL, status) is recorded.
 */
export const publishRegistration = registerJob(publishJob, async (ctx) => {
  const { organizationId, input } = ctx;
  const publication = await withTenant(organizationId, (tx) =>
    tx.contentPublication.findFirst({
      where: { id: input.publicationId, organizationId },
      include: { version: true, document: true, connection: true },
    }),
  );
  if (!publication) throw new NonRetryableJobError("Publication no longer exists");
  if (publication.status === "succeeded") return { skipped: "already published" };
  const { document, version, connection } = publication;
  // An earlier attempt got at least as far as calling the CMS (crashed, or failed retryably).
  const resumed = publication.status === "running" || publication.errorMessage !== null;
  const update = (data: Parameters<typeof updatePublication>[2]) =>
    updatePublication(organizationId, publication.id, data);

  try {
    await update({ status: "running", errorMessage: null });
    const publisher = publisherFor(organizationId, connection);
    const brand = await withTenant(organizationId, (tx) =>
      tx.brand.findFirstOrThrow({ where: { id: document.brandId }, select: { name: true } }),
    );
    const fields: PublishFields = {
      title: document.title,
      html: markdownToHtml(version.body),
      summary: version.metaDescription,
      authorName: brand.name,
      mode: publication.mode,
      scheduledFor: publication.scheduledFor,
    };
    const previous = await withTenant(organizationId, (tx) =>
      tx.contentPublication.findFirst({
        where: {
          documentId: document.id,
          connectionId: connection.id,
          status: "succeeded",
          OR: [{ remoteRef: { not: null } }, { remotePostId: { not: null } }],
        },
        orderBy: { completedAt: "desc" },
        select: { remoteRef: true, remotePostId: true },
      }),
    );
    const previousRef = previous?.remoteRef ?? (previous?.remotePostId ? String(previous.remotePostId) : null);
    let post: PublishedPost | null = null;
    let action: "created" | "updated" = "updated";
    if (previousRef) post = await publisher.update(previousRef, fields);
    if (!post && !previousRef && resumed) {
      const orphan = await publisher.findRecent(document.title, publication.createdAt);
      if (orphan) post = await publisher.update(orphan, fields);
    }
    if (!post) {
      post = await publisher.create(fields);
      action = "created";
    }
    const numeric = /^\d+$/.test(post.ref) ? Number(post.ref) : undefined;
    await update({
      status: "succeeded",
      remoteRef: post.ref,
      remotePostId: numeric,
      remoteUrl: post.link,
      remoteStatus: post.status,
      action,
      completedAt: new Date(),
    });
    return { postId: post.ref, action, status: post.status };
  } catch (error) {
    const retryable = isRetryable(error);
    const message = (error as Error).message.slice(0, 500);
    if (retryable && !ctx.isFinalAttempt) {
      await update({ status: "queued", errorMessage: message });
      throw error;
    }
    await withTenant(organizationId, async (tx) => {
      await tx.contentPublication.update({
        where: { id: publication.id },
        data: { status: "failed", errorMessage: message, completedAt: new Date() },
      });
      await notifyMembers(
        tx,
        organizationId,
        {
          kind: "content.publish_failed",
          title: `Publishing failed: ${document.title}`,
          body: message.slice(0, 280),
          link: `brands/${document.brandId}/content/${document.id}`,
          sourceId: publication.id,
        },
        { brandId: document.brandId },
      );
    });
    throw new NonRetryableJobError(message);
  }
});

async function updatePublication(
  organizationId: string,
  id: string,
  data: {
    status: string;
    errorMessage?: string | null;
    remotePostId?: number;
    remoteRef?: string;
    remoteUrl?: string;
    remoteStatus?: string;
    action?: string;
    completedAt?: Date;
  },
) {
  await withTenant(organizationId, (tx) => tx.contentPublication.update({ where: { id }, data }));
}
