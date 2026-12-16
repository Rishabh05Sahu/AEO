import { conflict, createLogger, forbidden, notFound } from "@statwide/core";
import { getSalesAssistant, type AssistantTurn } from "@statwide/answer-engines";
import { withTenant, withTrackingKey, type Prisma } from "@statwide/db";
import { z } from "zod";
import { buildContentEvidence } from "../content/evidence";
import { parseInput } from "../shared/parse-input";
import { ANSWER_ENGINE_CALL, recordUsage, remainingAnswerEngineCalls } from "../usage/usage.service";
import { suggestProducts, type SuggestedProduct } from "./products";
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

export interface StoredMessage extends AssistantTurn {
  at: string;
  cites?: string[];
  offerContact?: boolean;
  /** C2.5: catalog products shown with this reply. */
  products?: string[];
}
/** Catalog rows read per question; larger catalogs are matched on their most recent part. */
const MAX_CATALOG = 2000;
const PRODUCTS_REPLY = "These products match what you asked about:";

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
    // C2.5: products matching the question become evidence (so the reply may name them and
    // their prices) and are shown under the reply with view and add-to-cart links.
    const catalog = await tx.catalogProduct.findMany({
      where: { brandId: site.brandId, status: "active", url: { not: null } },
      orderBy: { syncedAt: "desc" },
      take: MAX_CATALOG,
      select: {
        id: true,
        title: true,
        description: true,
        url: true,
        status: true,
        priceMin: true,
        priceMax: true,
        currency: true,
        cartVariantId: true,
        available: true,
      },
    });
    const products = suggestProducts(
      input.q,
      catalog.map((c) => ({
        ...c,
        priceMin: c.priceMin?.toFixed(2) ?? null,
        priceMax: c.priceMax?.toFixed(2) ?? null,
      })),
    );
    products.forEach((p, i) => {
      const about = catalog
        .find((c) => c.id === p.id)
        ?.description.slice(0, 200)
        .trim();
      evidence.push({
        id: `P${i + 1}`,
        text: `${site.brand.name} sells "${p.title}"${p.price ? ` for ${p.price}` : ""}${p.cartUrl ? "" : " (currently not available to buy online)"}.${about ? ` ${about}` : ""}`,
      });
    });
    const remaining = await remainingAnswerEngineCalls(tx, site.organizationId);
    return { existing, evidence, remaining, products };
  });

  const history = ((loaded.existing?.messages ?? []) as unknown as StoredMessage[]).slice(-HISTORY_TURNS);
  const assistant = getSalesAssistant();
  let answer: { reply: string; cites: string[]; offerContact: boolean; replaced: boolean };
  let usage: { engine: string; model: string; inputTokens: number | null; outputTokens: number | null } | null = null;
  const withProducts = (fallback: typeof answer) =>
    loaded.products.length ? { reply: PRODUCTS_REPLY, cites: [], offerContact: false, replaced: true } : fallback;
  if (!assistant || loaded.remaining <= 0 || loaded.evidence.length === 0) {
    answer = withProducts({ reply: FALLBACK_REPLY, cites: [], offerContact: true, replaced: true });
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
      answer = withProducts({ reply: FALLBACK_REPLY, cites: [], offerContact: true, replaced: true });
    }
    if (answer.replaced && answer.reply === FALLBACK_REPLY) answer = withProducts(answer);
  }

  const at = now.toISOString();
  const added: StoredMessage[] = [
    { role: "visitor", text: input.q, at },
    {
      role: "assistant",
      text: answer.reply,
      at,
      cites: answer.cites,
      offerContact: answer.offerContact,
      ...(loaded.products.length ? { products: loaded.products.map((p) => p.id) } : {}),
    },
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
    products: loaded.products satisfies SuggestedProduct[],
  };
}
