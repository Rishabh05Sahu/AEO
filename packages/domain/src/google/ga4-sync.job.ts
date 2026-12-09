import { withScheduler, withTenant } from "@statwide/db";
import {
  defineJob,
  enqueueJob,
  NonRetryableJobError,
  registerJob,
  registerSystemJob,
  type JobQueue,
} from "@statwide/jobs";
import { z } from "zod";
import { cmsHttp } from "../content/cms/default-http";
import { classifyGa4, ga4Report } from "./analytics";
import { GoogleError } from "./oauth";
import { googleAccessToken } from "./search-console";

/** The last 28 full days (GA4 finishes processing a day within about 24-48 hours). */
export const GA4_WINDOW_DAYS = 28;
const DAY_MS = 24 * 60 * 60 * 1000;
const isoDay = (d: Date) => d.toISOString().slice(0, 10);

export const ga4SyncJob = defineJob({
  name: "google.sync-ga4",
  input: z.object({ connectionId: z.uuid() }),
  retryLimit: 2,
  retryDelaySeconds: 300,
  timeoutSeconds: 300,
  concurrency: 2,
});

export function queueGa4Sync(
  queue: JobQueue,
  organizationId: string,
  connectionId: string,
  bucket: string,
  by?: string,
) {
  return enqueueJob(
    queue,
    ga4SyncJob,
    { connectionId },
    { organizationId, idempotencyKey: `${connectionId}:ga4:${bucket}`, ...(by ? { createdById: by } : {}) },
  );
}

/** Replaces the brand's GA4 rows with the last 28 days, classified with the shared channel rules. */
export const ga4SyncRegistration = registerJob(ga4SyncJob, async ({ organizationId, input }) => {
  const connection = await withTenant(organizationId, (tx) =>
    tx.googleConnection.findFirst({
      where: { id: input.connectionId },
      include: { brand: { select: { domain: true } } },
    }),
  );
  if (!connection?.secret || !connection.ga4Property)
    throw new NonRetryableJobError("Google is disconnected or no GA4 property is chosen");
  const end = new Date(Date.now() - DAY_MS);
  const start = new Date(end.getTime() - (GA4_WINDOW_DAYS - 1) * DAY_MS);
  let rows;
  try {
    const token = await googleAccessToken(organizationId, connection.id);
    rows = await ga4Report(cmsHttp(), token, connection.ga4Property, {
      startDate: isoDay(start),
      endDate: isoDay(end),
    });
  } catch (error) {
    if (error instanceof GoogleError && !error.retryable) {
      await withTenant(organizationId, (tx) =>
        tx.googleConnection.update({
          where: { id: connection.id },
          data: { status: "failed", statusMessage: error.message.slice(0, 300) },
        }),
      );
      throw new NonRetryableJobError(error.message);
    }
    throw error;
  }
  const hosts = [connection.brand.domain.toLowerCase().replace(/^www\./, "")];
  const syncedAt = new Date();
  const unique = [...new Map(rows.map((r) => [`${r.date}|${r.source}|${r.medium}`, r])).values()];
  let fromAi = 0;
  const data = unique.map((r) => {
    const c = classifyGa4(r, hosts);
    if (c.channel === "ai") fromAi += r.sessions;
    return {
      organizationId,
      brandId: connection.brandId,
      connectionId: connection.id,
      date: new Date(r.date),
      source: r.source,
      medium: r.medium,
      ...c,
      sessions: r.sessions,
      keyEvents: r.keyEvents,
      syncedAt,
    };
  });
  await withTenant(organizationId, async (tx) => {
    await tx.ga4Traffic.deleteMany({ where: { brandId: connection.brandId } });
    await tx.ga4Traffic.createMany({ data });
    await tx.googleConnection.update({
      where: { id: connection.id },
      data: { status: "ok", statusMessage: null, ga4SyncedAt: syncedAt },
    });
  });
  return { rows: data.length, aiSessions: fromAi };
});

/** Daily at 05:30 UTC: every Google connection with a chosen GA4 property syncs once. */
export function ga4SyncDispatcher(queue: JobQueue) {
  return registerSystemJob(
    { name: "google.dispatch-ga4-syncs", cron: "30 5 * * *", timeoutSeconds: 300 },
    async (log) => {
      const connections = await withScheduler((tx) =>
        tx.googleConnection.findMany({
          where: { secret: { not: null }, ga4Property: { not: null } },
          select: { id: true, organizationId: true },
          take: 5000,
        }),
      );
      const day = new Date().toISOString().slice(0, 10);
      for (const c of connections) await queueGa4Sync(queue, c.organizationId, c.id, day);
      if (connections.length) log.info({ connections: connections.length }, "ga4 syncs dispatched");
    },
  );
}
