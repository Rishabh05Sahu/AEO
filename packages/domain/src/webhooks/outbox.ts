import { randomUUID } from "node:crypto";
import type { Prisma, Tx } from "@acknowleg/db";

export interface WebhookEvent {
  type: string;
  brandId: string | null;
  title: string;
  body: string;
  /** Path relative to the organization (as in notifications), turned into an absolute URL. */
  link: string | null;
  sourceId: string;
}

const appUrl = () => (process.env.APP_URL ?? "").replace(/\/$/, "");

/**
 * Transactional outbox: writes one pending delivery per active endpoint subscribed to the event,
 * inside the caller's transaction, so an event is sent only if what it reports was committed.
 * The same event id goes to every endpoint and is kept across retries.
 */
export async function recordWebhookEvent(tx: Tx, organizationId: string, event: WebhookEvent) {
  const endpoints = await tx.webhookEndpoint.findMany({
    where: { organizationId, active: true, events: { has: event.type } },
    select: { id: true },
  });
  if (endpoints.length === 0) return { eventId: null, deliveries: 0 };
  const eventId = randomUUID();
  const org = await tx.organization.findUniqueOrThrow({ where: { id: organizationId }, select: { slug: true } });
  const payload = {
    id: eventId,
    type: event.type,
    createdAt: new Date().toISOString(),
    organizationId,
    brandId: event.brandId,
    data: {
      title: event.title,
      body: event.body,
      url: event.link ? `${appUrl()}/o/${org.slug}/${event.link}` : null,
      sourceId: event.sourceId,
    },
  } satisfies Prisma.InputJsonValue;
  await tx.webhookDelivery.createMany({
    data: endpoints.map((e) => ({ organizationId, endpointId: e.id, eventId, eventType: event.type, payload })),
  });
  return { eventId, deliveries: endpoints.length };
}
