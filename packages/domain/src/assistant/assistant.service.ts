import { conflict, createLogger, forbidden, isUuid, notFound } from "@statwide/core";
import { getSalesAssistant, type AssistantTurn } from "@statwide/answer-engines";
import { withTenant, withTrackingKey, type Prisma } from "@statwide/db";
import { assertPermission, type TenantContext } from "@statwide/tenancy";
import { z } from "zod";
import { recordAudit } from "../audit";
import { buildContentEvidence } from "../content/evidence";
import { parseInput } from "../shared/parse-input";
import { ANSWER_ENGINE_CALL, recordUsage, remainingAnswerEngineCalls } from "../usage/usage.service";
import { FALLBACK_REPLY, verifyReply } from "./verify-reply";

const log = createLogger("assistant");
export const MAX_QUESTION = 500;
/** Visitor and assistant messages per conversation. */
export const MAX_MESSAGES = 20;
const HISTORY_TURNS = 8;
const toJson = (value: unknown) => value as Prisma.InputJsonValue;
const DEFAULT_GREETING = "Hi! Ask me anything about {brand}.";

const askSchema = z.object({
  k: z.string().max(40),
  a: z
    .string()
    .regex(/^[A-Za-z0-9-]{8,64}$/)
    .optional(),
  c: z.uuid().optional(),
  u: z.url().max(2000),
  q: z.string().trim().min(1).max(MAX_QUESTION),
});

interface StoredMessage extends AssistantTurn {
  at: string;
  cites?: string[];
  offerContact?: boolean;
}

const allowed = (host: string, hosts: string[]) => {
  const h = host.toLowerCase().replace(/^www\./, "");
  return hosts.some((a) => h === a || h.endsWith(`.${a}`));
};

async function siteFor(key: string, pageUrl: string, origin: string | null) {
  const site = await withTrackingKey(key, (tx) =>
    tx.trackingSite.findFirst({
      where: { publicKey: key },
      select: {
        id: true,
        organizationId: true,
        brandId: true,
        allowedHosts: true,
        assistantEnabled: true,
        assistantGreeting: true,
        assistantBookingUrl: true,
      },
    }),
  );
  if (!site) throw notFound("Tracking site");
  const originHost = origin ? URL.parse(origin)?.hostname : undefined;
  if (
    !allowed(new URL(pageUrl).hostname, site.allowedHosts) ||
    (origin && (!originHost || !allowed(originHost, site.allowedHosts)))
  )
    throw forbidden("This page is not on the site's allowed hosts");
  // The site key context cannot read brands (RLS); the brand is read inside its organization.
  const brand = await withTenant(site.organizationId, (tx) =>
    tx.brand.findUniqueOrThrow({ where: { id: site.brandId }, select: { name: true } }),
  );
  return { ...site, brand };
}

/** Public: whether the widget should appear on this page, and its greeting. */
export async function getAssistantConfig(input: { k: string; u: string }, origin: string | null) {
  const site = await siteFor(input.k, input.u, origin);
  return {
    enabled: site.assistantEnabled,
    brandName: site.brand.name,
    greeting: (site.assistantGreeting?.trim() || DEFAULT_GREETING).replaceAll("{brand}", site.brand.name),
    bookingUrl: site.assistantBookingUrl,
  };
}

/**
 * LEAD-05 public endpoint: answers one visitor message from the brand's active claims and
 * description. History comes from the stored conversation, never from the browser. Each model
 * reply counts against the organization's monthly AI call budget; without budget or a model the
 * visitor is offered contact instead. Replies are verified by code (verifyReply).
 */
export async function askAssistant(raw: unknown, meta: { origin: string | null; now?: Date }) {
  const input = parseInput(askSchema, raw);
  const now = meta.now ?? new Date();
  const site = await siteFor(input.k, input.u, meta.origin);
  if (!site.assistantEnabled) throw forbidden("The assistant is not enabled for this site");

  const loaded = await withTenant(site.organizationId, async (tx) => {
    const existing = input.c
      ? await tx.assistantConversation.findFirst({ where: { id: input.c, siteId: site.id } })
      : null;
    if (existing && existing.messageCount >= MAX_MESSAGES)
      throw conflict("This conversation is full; leave your email and the team will reply");
    const claims = await buildContentEvidence(tx, {
      organizationId: site.organizationId,
      brandId: site.brandId,
      brandName: site.brand.name,
      competitor: null,
    });
    const brand = await tx.brand.findUniqueOrThrow({ where: { id: site.brandId }, select: { description: true } });
    const evidence = claims.map((c) => ({ id: c.id, text: c.text }));
    if (brand.description?.trim())
      evidence.push({ id: "B1", text: `${site.brand.name} describes itself as: ${brand.description.trim()}` });
    const remaining = await remainingAnswerEngineCalls(tx, site.organizationId);
    return { existing, evidence, remaining };
  });

  const history = ((loaded.existing?.messages ?? []) as unknown as StoredMessage[]).slice(-HISTORY_TURNS);
  const assistant = getSalesAssistant();
  let answer: { reply: string; cites: string[]; offerContact: boolean; replaced: boolean };
  let usage: { engine: string; model: string; inputTokens: number | null; outputTokens: number | null } | null = null;
  if (!assistant || loaded.remaining <= 0 || loaded.evidence.length === 0) {
    answer = { reply: FALLBACK_REPLY, cites: [], offerContact: true, replaced: true };
  } else {
    try {
      const rawAnswer = await assistant.answer({
        brandName: site.brand.name,
        evidence: loaded.evidence,
        history: history.map(({ role, text }) => ({ role, text })),
        question: input.q,
      });
      const parsed = assistant.parse(rawAnswer);
      usage = { engine: rawAnswer.engine, model: rawAnswer.model, ...parsed.usage };
      answer = verifyReply(parsed, loaded.evidence);
    } catch (error) {
      log.warn({ err: error, siteId: site.id }, "assistant model call failed");
      answer = { reply: FALLBACK_REPLY, cites: [], offerContact: true, replaced: true };
    }
  }

  const at = now.toISOString();
  const added: StoredMessage[] = [
    { role: "visitor", text: input.q, at },
    { role: "assistant", text: answer.reply, at, cites: answer.cites, offerContact: answer.offerContact },
  ];
  const conversationId = await withTenant(site.organizationId, async (tx) => {
    if (usage)
      await recordUsage(tx, site.organizationId, {
        meter: ANSWER_ENGINE_CALL,
        provider: usage.engine,
        model: usage.model,
        inputTokens: usage.inputTokens,
        outputTokens: usage.outputTokens,
      });
    if (loaded.existing) {
      const messages = [...(loaded.existing.messages as unknown as StoredMessage[]), ...added];
      await tx.assistantConversation.update({
        where: { id: loaded.existing.id },
        data: { messages: toJson(messages), messageCount: messages.length },
      });
      return loaded.existing.id;
    }
    const created = await tx.assistantConversation.create({
      data: {
        organizationId: site.organizationId,
        brandId: site.brandId,
        siteId: site.id,
        anonymousId: input.a ?? null,
        messages: toJson(added),
        messageCount: added.length,
        pageUrl: input.u,
      },
      select: { id: true },
    });
    return created.id;
  });
  return {
    conversationId,
    reply: answer.reply,
    offerContact: answer.offerContact,
    bookingUrl: answer.offerContact ? site.assistantBookingUrl : null,
  };
}

export const assistantSettingsSchema = z.object({
  enabled: z.boolean(),
  greeting: z.string().trim().max(200).optional(),
  /** CNV-02: https only; empty clears it. */
  bookingUrl: z
    .union([
      z.literal(""),
      z
        .url()
        .max(500)
        .refine((u) => u.startsWith("https://"), "Use an https:// link"),
    ])
    .optional(),
});

export async function updateAssistantSettings(ctx: TenantContext, brandId: string, raw: unknown) {
  assertPermission(ctx, "revenue:manage");
  const input = parseInput(assistantSettingsSchema, raw);
  if (!isUuid(brandId)) throw notFound("Brand");
  await withTenant(ctx.organizationId, async (tx) => {
    const site = await tx.trackingSite.findFirst({ where: { organizationId: ctx.organizationId, brandId } });
    if (!site) throw notFound("Tracking site");
    await tx.trackingSite.update({
      where: { id: site.id },
      data: {
        assistantEnabled: input.enabled,
        assistantGreeting: input.greeting || null,
        assistantBookingUrl: input.bookingUrl || null,
      },
    });
    await recordAudit(tx, ctx, {
      action: "revenue.assistant_settings",
      targetType: "tracking_site",
      targetId: site.id,
      metadata: { enabled: input.enabled, booking: Boolean(input.bookingUrl) },
    });
  });
}

/** The brand's assistant settings, what it may state, and its recent conversations. */
export async function getAssistantOverview(ctx: TenantContext, brandId: string) {
  assertPermission(ctx, "revenue:read");
  if (!isUuid(brandId)) throw notFound("Brand");
  return withTenant(ctx.organizationId, async (tx) => {
    const brand = await tx.brand.findFirst({
      where: { id: brandId, organizationId: ctx.organizationId },
      select: { description: true },
    });
    if (!brand) throw notFound("Brand");
    const site = await tx.trackingSite.findFirst({
      where: { organizationId: ctx.organizationId, brandId },
      select: { assistantEnabled: true, assistantGreeting: true, assistantBookingUrl: true, publicKey: true },
    });
    const [claims, conversations] = await Promise.all([
      tx.brandClaim.count({ where: { brandId, isActive: true } }),
      tx.assistantConversation.findMany({
        where: { brandId },
        orderBy: { updatedAt: "desc" },
        take: 50,
        select: {
          id: true,
          messages: true,
          messageCount: true,
          pageUrl: true,
          createdAt: true,
          lead: { select: { email: true } },
        },
      }),
    ]);
    return {
      site,
      evidenceCount: claims + (brand.description?.trim() ? 1 : 0),
      conversations: conversations.map((c) => ({ ...c, messages: c.messages as unknown as StoredMessage[] })),
    };
  });
}
