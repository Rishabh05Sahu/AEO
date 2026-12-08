import { notFound, validationFailed } from "@acknowleg/core";
import { withTenant, type Tx } from "@acknowleg/db";
import { assertPermission, type TenantContext } from "@acknowleg/tenancy";
import { z } from "zod";
import { recordAudit } from "../../audit";
import { requireBrand } from "../../brands/brand.service";
import { parseInput } from "../../shared/parse-input";

async function requireTopic(tx: Tx, brandId: string, topicId: string) {
  const topic = z.uuid().safeParse(topicId).success
    ? await tx.promptTopic.findFirst({ where: { id: topicId, brandId } })
    : null;
  if (!topic) throw notFound("Topic");
  return topic;
}

const renameSchema = z.object({ name: z.string().trim().min(1).max(80) });

/** Renames a topic; the name is then kept through regrouping. */
export async function renameTopic(ctx: TenantContext, brandId: string, topicId: string, input: unknown) {
  assertPermission(ctx, "prompt:write");
  const { name } = parseInput(renameSchema, input);
  return withTenant(ctx.organizationId, async (tx) => {
    await requireBrand(tx, ctx, brandId);
    await requireTopic(tx, brandId, topicId);
    const topic = await tx.promptTopic.update({ where: { id: topicId }, data: { name, nameSource: "user" } });
    await recordAudit(tx, ctx, {
      action: "prompt.topic_renamed",
      targetType: "topic",
      targetId: topicId,
      metadata: { name },
    });
    return topic;
  });
}

const moveSchema = z.object({
  /** A topic id, "new" (a new topic of its own), "none" (no topic) or "auto" (let grouping decide). */
  destination: z.union([z.uuid(), z.enum(["new", "none", "auto"])]),
});

/** Moves one prompt. Every choice except "auto" pins it, so regrouping leaves it where it was put. */
export async function movePromptToTopic(ctx: TenantContext, brandId: string, promptId: string, input: unknown) {
  assertPermission(ctx, "prompt:write");
  const { destination } = parseInput(moveSchema, input);
  return withTenant(ctx.organizationId, async (tx) => {
    await requireBrand(tx, ctx, brandId);
    const prompt = z.uuid().safeParse(promptId).success
      ? await tx.prompt.findFirst({ where: { id: promptId, brandId } })
      : null;
    if (!prompt) throw notFound("Prompt");

    let data: { topicId?: string | null; topicPinned: boolean };
    if (destination === "auto") data = { topicPinned: false };
    else if (destination === "none") data = { topicId: null, topicPinned: true };
    else if (destination === "new") {
      const created = await tx.promptTopic.create({
        data: { organizationId: ctx.organizationId, brandId, name: prompt.text.slice(0, 80), nameSource: "user" },
      });
      data = { topicId: created.id, topicPinned: true };
    } else data = { topicId: (await requireTopic(tx, brandId, destination)).id, topicPinned: true };

    const updated = await tx.prompt.update({ where: { id: prompt.id }, data });
    await removeEmptyTopics(tx, brandId);
    await recordAudit(tx, ctx, {
      action: "prompt.topic_changed",
      targetType: "prompt",
      targetId: prompt.id,
      metadata: { destination },
    });
    return updated;
  });
}

/** Moves every prompt of one topic into another (pinned there) and removes the emptied topic. */
export async function mergeTopics(ctx: TenantContext, brandId: string, sourceId: string, input: unknown) {
  assertPermission(ctx, "prompt:write");
  const { targetId } = parseInput(z.object({ targetId: z.uuid() }), input);
  if (targetId === sourceId) throw validationFailed("Choose a different topic to merge into");
  return withTenant(ctx.organizationId, async (tx) => {
    await requireBrand(tx, ctx, brandId);
    await requireTopic(tx, brandId, sourceId);
    const target = await requireTopic(tx, brandId, targetId);
    await tx.prompt.updateMany({
      where: { brandId, topicId: sourceId },
      data: { topicId: target.id, topicPinned: true },
    });
    await tx.promptTopic.delete({ where: { id: sourceId } });
    await recordAudit(tx, ctx, {
      action: "prompt.topics_merged",
      targetType: "topic",
      targetId: target.id,
      metadata: { from: sourceId },
    });
    return target;
  });
}

async function removeEmptyTopics(tx: Tx, brandId: string) {
  await tx.promptTopic.deleteMany({ where: { brandId, prompts: { none: {} } } });
}
