import { randomBytes, randomUUID } from "node:crypto";
import { isUuid, notFound, validationFailed } from "@statwide/core";
import { encryptSecret } from "@statwide/core/secrets";
import { withTenant, type Tx } from "@statwide/db";
import type { JobQueue } from "@statwide/jobs";
import { assertPermission, type TenantContext } from "@statwide/tenancy";
import { z } from "zod";
import { recordAudit } from "../audit";
import { parseInput } from "../shared/parse-input";
import { enqueueDelivery, secretContext } from "./deliver.job";
import { WEBHOOK_EVENT_TYPES } from "./events";
import { isSlackWebhookUrl, WEBHOOK_FORMATS } from "./slack";

const MAX_ENDPOINTS = 10;

/** HTTPS only; plain http only for local development origins listed in WEBHOOK_DEV_ALLOWED_ORIGINS. */
function checkUrl(value: string): string {
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    throw validationFailed("Enter a full URL, e.g. https://example.com/webhooks/agp");
  }
  const devOrigins =
    process.env.NODE_ENV === "production"
      ? []
      : (process.env.WEBHOOK_DEV_ALLOWED_ORIGINS ?? "")
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean);
  if (url.protocol !== "https:" && !devOrigins.includes(url.origin))
    throw validationFailed("Webhook URLs must use https");
  if (url.username || url.password) throw validationFailed("Put credentials in your receiver, not in the URL");
  return url.toString();
}

const endpointSchema = z
  .object({
    url: z.string().max(2000).transform(checkUrl),
    description: z.string().trim().max(200).default(""),
    events: z.array(z.enum(WEBHOOK_EVENT_TYPES as [string, ...string[]])).min(1, "Choose at least one event"),
    format: z.enum(WEBHOOK_FORMATS).default("statwide"),
  })
  .refine((e) => e.format !== "slack" || isSlackWebhookUrl(e.url), {
    message: "Slack endpoints must be a Slack incoming-webhook URL (https://hooks.slack.com/…)",
    path: ["url"],
  });

const newSecret = () => `whsec_${randomBytes(32).toString("base64url")}`;

async function requireEndpoint(tx: Tx, endpointId: string) {
  const endpoint = isUuid(endpointId) ? await tx.webhookEndpoint.findFirst({ where: { id: endpointId } }) : null;
  if (!endpoint) throw notFound("Webhook endpoint");
  return endpoint;
}

/** API-04: adds an endpoint; the signing secret is returned once (stored encrypted, for signing). */
export async function createWebhookEndpoint(ctx: TenantContext, input: unknown) {
  assertPermission(ctx, "webhook:manage");
  const data = parseInput(endpointSchema, input);
  const secret = newSecret();
  const endpoint = await withTenant(ctx.organizationId, async (tx) => {
    if ((await tx.webhookEndpoint.count()) >= MAX_ENDPOINTS)
      throw validationFailed(`At most ${MAX_ENDPOINTS} endpoints`);
    const created = await tx.webhookEndpoint.create({
      data: {
        ...data,
        events: [...new Set(data.events)],
        organizationId: ctx.organizationId,
        secret: encryptSecret(secret, secretContext(ctx.organizationId)),
        createdById: ctx.userId,
      },
      select: { id: true, url: true, events: true },
    });
    await recordAudit(tx, ctx, {
      action: "webhook.created",
      targetType: "webhook_endpoint",
      targetId: created.id,
      metadata: { url: created.url, events: created.events },
    });
    return created;
  });
  return { ...endpoint, secret };
}

export async function listWebhookEndpoints(ctx: TenantContext) {
  assertPermission(ctx, "webhook:manage");
  return withTenant(ctx.organizationId, (tx) =>
    tx.webhookEndpoint.findMany({
      orderBy: { createdAt: "asc" },
      select: {
        id: true,
        url: true,
        description: true,
        events: true,
        format: true,
        active: true,
        failureCount: true,
        disabledReason: true,
        createdAt: true,
        deliveries: {
          orderBy: { createdAt: "desc" },
          take: 10,
          select: {
            id: true,
            eventType: true,
            status: true,
            attempts: true,
            lastStatusCode: true,
            lastError: true,
            createdAt: true,
            deliveredAt: true,
            nextAttemptAt: true,
          },
        },
      },
    }),
  );
}

/** Turns an endpoint on or off (turning on clears the failure count). */
export async function setWebhookActive(ctx: TenantContext, endpointId: string, active: boolean) {
  assertPermission(ctx, "webhook:manage");
  await withTenant(ctx.organizationId, async (tx) => {
    await requireEndpoint(tx, endpointId);
    await tx.webhookEndpoint.update({
      where: { id: endpointId },
      data: { active, ...(active ? { failureCount: 0, disabledReason: null } : {}) },
    });
    await recordAudit(tx, ctx, {
      action: active ? "webhook.enabled" : "webhook.disabled",
      targetType: "webhook_endpoint",
      targetId: endpointId,
    });
  });
}

/** Replaces the signing secret (returned once); deliveries signed afterwards use the new one. */
export async function rotateWebhookSecret(ctx: TenantContext, endpointId: string) {
  assertPermission(ctx, "webhook:manage");
  const secret = newSecret();
  await withTenant(ctx.organizationId, async (tx) => {
    await requireEndpoint(tx, endpointId);
    await tx.webhookEndpoint.update({
      where: { id: endpointId },
      data: { secret: encryptSecret(secret, secretContext(ctx.organizationId)) },
    });
    await recordAudit(tx, ctx, {
      action: "webhook.secret_rotated",
      targetType: "webhook_endpoint",
      targetId: endpointId,
    });
  });
  return { secret };
}

export async function deleteWebhookEndpoint(ctx: TenantContext, endpointId: string) {
  assertPermission(ctx, "webhook:manage");
  await withTenant(ctx.organizationId, async (tx) => {
    await requireEndpoint(tx, endpointId);
    await tx.webhookEndpoint.delete({ where: { id: endpointId } });
    await recordAudit(tx, ctx, { action: "webhook.deleted", targetType: "webhook_endpoint", targetId: endpointId });
  });
}

/** Sends a `webhook.test` event to one endpoint now (it still retries like any delivery). */
export async function sendTestWebhook(ctx: TenantContext, queue: JobQueue, endpointId: string) {
  assertPermission(ctx, "webhook:manage");
  const delivery = await withTenant(ctx.organizationId, async (tx) => {
    const endpoint = await requireEndpoint(tx, endpointId);
    if (!endpoint.active) throw validationFailed("Turn the endpoint on first");
    const eventId = randomUUID();
    return tx.webhookDelivery.create({
      data: {
        organizationId: ctx.organizationId,
        endpointId,
        eventId,
        eventType: "webhook.test",
        payload: {
          id: eventId,
          type: "webhook.test",
          createdAt: new Date().toISOString(),
          organizationId: ctx.organizationId,
          brandId: null,
          data: { title: "Test event", body: "Sent from the Webhooks page.", url: null, sourceId: eventId },
        },
      },
      select: { id: true },
    });
  });
  await enqueueDelivery(queue, ctx.organizationId, delivery.id, 0);
  return delivery;
}
