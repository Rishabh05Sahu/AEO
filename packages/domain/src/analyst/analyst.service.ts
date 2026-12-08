import { getAnalyst } from "@acknowleg/answer-engines";
import { conflict, isUuid, notFound, validationFailed } from "@acknowleg/core";
import { withTenant, withTenantUser } from "@acknowleg/db";
import { enqueueJob, type JobQueue } from "@acknowleg/jobs";
import { assertPermission, type TenantContext } from "@acknowleg/tenancy";
import { z } from "zod";
import { requireBrand } from "../brands/brand.service";
import { parseInput } from "../shared/parse-input";
import { answerQuestionJob, MAX_MESSAGES_PER_CONVERSATION, questionSchema } from "./analyst.schema";

const cited = z.array(z.object({ text: z.string(), cites: z.array(z.string()) }));
const actionsSchema = z.array(z.object({ title: z.string(), cites: z.array(z.string()) }));
const evidenceSchema = z.array(
  z.object({
    id: z.string(),
    tool: z.string(),
    args: z.record(z.string(), z.string()),
    facts: z.array(z.string()),
    link: z.string().nullable(),
  }),
);

const inUserScope = <T>(ctx: TenantContext, fn: Parameters<typeof withTenantUser<T>>[2]) =>
  withTenantUser(ctx.organizationId, ctx.userId, fn);

async function queueAnswer(ctx: TenantContext, queue: JobQueue, messageId: string) {
  await enqueueJob(
    queue,
    answerQuestionJob,
    { messageId, userId: ctx.userId },
    { organizationId: ctx.organizationId, createdById: ctx.userId, idempotencyKey: messageId },
  );
}

function assertAvailable(ctx: TenantContext) {
  assertPermission(ctx, "analyst:use");
  if (!getAnalyst()) throw validationFailed("No AI model is configured for the analyst");
}

/** Starts a private conversation about a brand with a first question. */
export async function startConversation(ctx: TenantContext, queue: JobQueue, brandId: string, input: unknown) {
  assertAvailable(ctx);
  const { question } = parseInput(questionSchema, input);
  await withTenant(ctx.organizationId, (tx) => requireBrand(tx, ctx, brandId));
  const { conversation, message } = await inUserScope(ctx, async (tx) => {
    const conversation = await tx.analystConversation.create({
      data: { organizationId: ctx.organizationId, brandId, userId: ctx.userId, title: question.slice(0, 120) },
    });
    const message = await tx.analystMessage.create({
      data: { organizationId: ctx.organizationId, conversationId: conversation.id, userId: ctx.userId, question },
    });
    return { conversation, message };
  });
  await queueAnswer(ctx, queue, message.id);
  return conversation;
}

/** A follow-up question in one of the member's own conversations. */
export async function askFollowUp(ctx: TenantContext, queue: JobQueue, conversationId: string, input: unknown) {
  assertAvailable(ctx);
  const { question } = parseInput(questionSchema, input);
  const message = await inUserScope(ctx, async (tx) => {
    const conversation = isUuid(conversationId)
      ? await tx.analystConversation.findFirst({ where: { id: conversationId } })
      : null;
    if (!conversation) throw notFound("Conversation");
    const messages = await tx.analystMessage.findMany({ where: { conversationId }, select: { status: true } });
    if (messages.length >= MAX_MESSAGES_PER_CONVERSATION) throw conflict("This conversation is full; start a new one");
    if (messages.some((m) => m.status === "queued" || m.status === "running"))
      throw conflict("Wait for the current answer");
    return tx.analystMessage.create({
      data: { organizationId: ctx.organizationId, conversationId, userId: ctx.userId, question },
    });
  });
  await queueAnswer(ctx, queue, message.id);
  return message;
}

/** The member's own conversations about a brand (others' conversations are invisible by RLS). */
export async function listConversations(ctx: TenantContext, brandId: string) {
  assertPermission(ctx, "analyst:use");
  return inUserScope(ctx, (tx) =>
    tx.analystConversation.findMany({ where: { brandId }, orderBy: { updatedAt: "desc" }, take: 50 }),
  );
}

export async function getConversation(ctx: TenantContext, conversationId: string) {
  assertPermission(ctx, "analyst:use");
  return inUserScope(ctx, async (tx) => {
    const conversation = isUuid(conversationId)
      ? await tx.analystConversation.findFirst({
          where: { id: conversationId },
          include: { messages: { orderBy: { createdAt: "asc" } } },
        })
      : null;
    if (!conversation) throw notFound("Conversation");
    return {
      ...conversation,
      available: getAnalyst() !== null,
      messages: conversation.messages.map((m) => ({
        ...m,
        paragraphs: cited.parse(m.paragraphs),
        actions: actionsSchema.parse(m.actions),
        evidence: evidenceSchema.parse(m.evidence),
        dropped: m.dropped as Record<string, number>,
      })),
    };
  });
}
