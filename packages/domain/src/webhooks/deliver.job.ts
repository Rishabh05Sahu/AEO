import { decryptSecret } from "@statwide/core/secrets";
import { withScheduler, withTenant } from "@statwide/db";
import { defineJob, enqueueJob, registerJob, registerSystemJob, type JobQueue } from "@statwide/jobs";
import { z } from "zod";
import { cmsHttp } from "../content/cms/default-http";
import { SIGNATURE_HEADER, signPayload } from "./events";
import { slackMessage } from "./slack";

/** Retry schedule after a failed attempt (about two days in total); then the delivery fails. */
export const RETRY_DELAYS_MS = [
  60_000,
  5 * 60_000,
  30 * 60_000,
  2 * 3_600_000,
  6 * 3_600_000,
  12 * 3_600_000,
  24 * 3_600_000,
];
/** Consecutive failed attempts after which an endpoint is switched off. */
export const DISABLE_AFTER_FAILURES = 50;
const MAX_PER_TICK = 500;

export const secretContext = (organizationId: string) => `webhook:${organizationId}`;

export const deliverJob = defineJob({
  name: "webhooks.deliver",
  input: z.object({ deliveryId: z.uuid() }),
  retryLimit: 0,
  retryDelaySeconds: 60,
  timeoutSeconds: 60,
  concurrency: 5,
});

/**
 * API-04: one attempt to POST a delivery (signed, 10-second timeout, SSRF-guarded transport).
 * Any 2xx is success; otherwise the next attempt is scheduled in the database, not in the queue,
 * so the dispatcher drives retries and an outage never loses events.
 */
export const deliverRegistration = registerJob(deliverJob, async ({ organizationId, input }) => {
  const loaded = await withTenant(organizationId, (tx) =>
    tx.webhookDelivery.findFirst({
      where: { id: input.deliveryId, status: "pending" },
      include: { endpoint: { select: { id: true, url: true, secret: true, active: true, format: true } } },
    }),
  );
  if (!loaded) return { skipped: "not pending" };
  if (!loaded.endpoint.active) {
    await withTenant(organizationId, (tx) =>
      tx.webhookDelivery.update({
        where: { id: loaded.id },
        data: { status: "failed", lastError: "Endpoint disabled" },
      }),
    );
    return { skipped: "endpoint disabled" };
  }
  // A12: Slack endpoints get a Slack message; everything else the signed JSON event.
  const body = JSON.stringify(loaded.endpoint.format === "slack" ? slackMessage(loaded.payload) : loaded.payload);
  const timestamp = Math.floor(Date.now() / 1000);
  let statusCode: number | null = null;
  let error: string | null = null;
  try {
    const response = await cmsHttp()({
      url: loaded.endpoint.url,
      method: "POST",
      headers: {
        "content-type": "application/json",
        "user-agent": "Statwide-Webhooks/1.0",
        [SIGNATURE_HEADER]: signPayload(
          decryptSecret(loaded.endpoint.secret, secretContext(organizationId)),
          body,
          timestamp,
        ),
        "agp-event-id": loaded.eventId,
        "agp-event-type": loaded.eventType,
      },
      body,
    });
    statusCode = response.status;
    if (response.status < 200 || response.status >= 300) error = `HTTP ${response.status}`;
  } catch (e) {
    error = (e as Error).message.slice(0, 300);
  }
  const attempts = loaded.attempts + 1;
  await withTenant(organizationId, async (tx) => {
    if (!error) {
      await tx.webhookDelivery.update({
        where: { id: loaded.id },
        data: { status: "succeeded", attempts, lastStatusCode: statusCode, lastError: null, deliveredAt: new Date() },
      });
      await tx.webhookEndpoint.update({ where: { id: loaded.endpoint.id }, data: { failureCount: 0 } });
      return;
    }
    const delay = RETRY_DELAYS_MS[attempts - 1];
    await tx.webhookDelivery.update({
      where: { id: loaded.id },
      data: {
        status: delay === undefined ? "failed" : "pending",
        attempts,
        lastStatusCode: statusCode,
        lastError: error,
        nextAttemptAt: new Date(Date.now() + (delay ?? 0)),
      },
    });
    const endpoint = await tx.webhookEndpoint.update({
      where: { id: loaded.endpoint.id },
      data: { failureCount: { increment: 1 } },
      select: { failureCount: true },
    });
    if (endpoint.failureCount >= DISABLE_AFTER_FAILURES) {
      await tx.webhookEndpoint.update({
        where: { id: loaded.endpoint.id },
        data: {
          active: false,
          disabledReason: `Switched off after ${DISABLE_AFTER_FAILURES} failed attempts in a row`,
        },
      });
    }
  });
  return { status: error ? "failed_attempt" : "succeeded", statusCode, attempts };
});

export async function enqueueDelivery(queue: JobQueue, organizationId: string, deliveryId: string, attempts: number) {
  await enqueueJob(queue, deliverJob, { deliveryId }, { organizationId, idempotencyKey: `${deliveryId}:${attempts}` });
}

/** Finds due deliveries across organizations (scheduler context) and queues one attempt each. */
export async function dispatchDueDeliveries(queue: JobQueue, now = new Date()) {
  const due = await withScheduler((tx) =>
    tx.webhookDelivery.findMany({
      where: { status: "pending", nextAttemptAt: { lte: now } },
      select: { id: true, organizationId: true, attempts: true },
      orderBy: { nextAttemptAt: "asc" },
      take: MAX_PER_TICK,
    }),
  );
  for (const d of due) await enqueueDelivery(queue, d.organizationId, d.id, d.attempts);
  return { queued: due.length };
}

export function webhookDispatcher(queue: JobQueue) {
  return registerSystemJob({ name: "webhooks.dispatch", cron: "* * * * *", timeoutSeconds: 55 }, async (log) => {
    const { queued } = await dispatchDueDeliveries(queue);
    if (queued) log.info({ queued }, "webhook deliveries queued");
  });
}
