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
import { GoogleError } from "./oauth";
import { googleAccessToken, topQueries } from "./search-console";

/** Search Console data settles after about 3 days; a 28-day window ending then is stable. */
export const SEARCH_WINDOW_DAYS = 28;
const SETTLE_DAYS = 3;
const DAY_MS = 24 * 60 * 60 * 1000;
const isoDay = (d: Date) => d.toISOString().slice(0, 10);

export const searchSyncJob = defineJob({
  name: "google.sync-search",
  input: z.object({ connectionId: z.uuid() }),
  retryLimit: 2,
  retryDelaySeconds: 300,
  timeoutSeconds: 300,
  concurrency: 2,
});

/** Replaces the brand's stored queries with the top 5,000 of the last settled 28 days. */
export const searchSyncRegistration = registerJob(searchSyncJob, async ({ organizationId, input }) => {
  const connection = await withTenant(organizationId, (tx) =>
    tx.googleConnection.findFirst({ where: { id: input.connectionId } }),
  );
  if (!connection?.secret || !connection.searchConsoleSite)
    throw new NonRetryableJobError("Google is disconnected or no Search Console property is chosen");
  const end = new Date(Date.now() - SETTLE_DAYS * DAY_MS);
  const start = new Date(end.getTime() - (SEARCH_WINDOW_DAYS - 1) * DAY_MS);
  let rows;
  try {
    const token = await googleAccessToken(organizationId, connection.id);
    rows = await topQueries(cmsHttp(), token, connection.searchConsoleSite, {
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
  const syncedAt = new Date();
  // Distinct by query (Search Console rows are already unique per query; this is a guard).
  const unique = [...new Map(rows.map((r) => [r.query, r])).values()];
  await withTenant(organizationId, async (tx) => {
    await tx.searchQuery.deleteMany({ where: { brandId: connection.brandId } });
    await tx.searchQuery.createMany({
      data: unique.map((r) => ({
        organizationId,
        brandId: connection.brandId,
        connectionId: connection.id,
        ...r,
        periodStart: new Date(isoDay(start)),
        periodEnd: new Date(isoDay(end)),
        syncedAt,
      })),
    });
    await tx.googleConnection.update({
      where: { id: connection.id },
      data: { status: "ok", statusMessage: null, lastSyncedAt: syncedAt },
    });
  });
  return { queries: unique.length };
});

/** Daily at 05:00 UTC: every Google connection with a chosen property syncs once. */
export function searchSyncDispatcher(queue: JobQueue) {
  return registerSystemJob(
    { name: "google.dispatch-search-syncs", cron: "0 5 * * *", timeoutSeconds: 300 },
    async (log) => {
      const connections = await withScheduler((tx) =>
        tx.googleConnection.findMany({
          where: { secret: { not: null }, searchConsoleSite: { not: null } },
          select: { id: true, organizationId: true },
          take: 5000,
        }),
      );
      const day = new Date().toISOString().slice(0, 10);
      for (const c of connections)
        await enqueueJob(
          queue,
          searchSyncJob,
          { connectionId: c.id },
          { organizationId: c.organizationId, idempotencyKey: `${c.id}:gsc:${day}` },
        );
      if (connections.length) log.info({ connections: connections.length }, "search syncs dispatched");
    },
  );
}
