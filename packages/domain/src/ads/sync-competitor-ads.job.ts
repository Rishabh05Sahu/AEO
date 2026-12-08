import type { Logger } from "@acknowleg/core";
import { withScheduler, withTenant } from "@acknowleg/db";
import {
  enqueueJob,
  NonRetryableJobError,
  registerJob,
  registerSystemJob,
  type JobQueue,
  type SystemJobRegistration,
} from "@acknowleg/jobs";
import { getStorage, tenantKey } from "@acknowleg/storage";
import { notifyMembers } from "../notifications";
import { recordUsage } from "../usage";
import { getAdLibrary } from "./ad-library/registry";
import { AdLibraryError } from "./ad-library/types";
import { MAX_ADS_PER_SYNC, SYNC_INTERVAL_MS, syncCompetitorAdsJob } from "./competitor-ads.schema";

/** Usage meter for ad library requests (free, but rate-limited by Meta). */
export const AD_LIBRARY_CALL = "ad_library.call";
const MAX_SOURCES_PER_TICK = 100;

async function setStatus(organizationId: string, sourceId: string, lastStatus: string) {
  await withTenant(organizationId, (tx) =>
    tx.competitorAdSource.updateMany({ where: { id: sourceId }, data: { lastStatus, lastSyncAt: new Date() } }),
  );
}

/**
 * Reads a competitor's ads from the ad library, stores the redacted responses, and upserts each
 * ad by its library id. New ads after the first sync alert members once per sync.
 */
export const syncCompetitorAdsRegistration = registerJob(syncCompetitorAdsJob, async (ctx) => {
  const { organizationId, input } = ctx;
  const source = await withTenant(organizationId, (tx) =>
    tx.competitorAdSource.findFirst({
      where: { id: input.sourceId, isActive: true },
      include: { competitor: { select: { id: true, name: true } } },
    }),
  );
  if (!source) return { status: "skipped", reason: "source removed or paused" };
  const library = getAdLibrary();
  if (!library) {
    await setStatus(organizationId, source.id, "Meta Ad Library API is not configured");
    throw new NonRetryableJobError("No ad library is configured");
  }

  let result;
  try {
    result = await library.search({ pageIds: source.pageIds, countries: source.countries, limit: MAX_ADS_PER_SYNC });
  } catch (error) {
    if (error instanceof AdLibraryError) {
      if (!error.retryable || ctx.isFinalAttempt) await setStatus(organizationId, source.id, error.message);
      if (!error.retryable) throw new NonRetryableJobError(error.message);
    }
    throw error;
  }

  const storage = getStorage();
  for (const [i, page] of result.rawPages.entries()) {
    await storage.put(
      tenantKey(organizationId, "competitor-ads", source.id, `${ctx.jobRunId}-${i}.json`),
      page,
      "application/json",
    );
  }

  const sourceName = library.kind === "fixture" ? "fixture" : "meta_ad_library_api";
  const now = new Date();
  return withTenant(organizationId, async (tx) => {
    const ids = result.ads.map((ad) => ad.externalId);
    const known = new Set(
      (
        await tx.competitorAd.findMany({
          where: { competitorId: source.competitorId, platform: "meta", externalId: { in: ids } },
          select: { externalId: true },
        })
      ).map((ad) => ad.externalId),
    );
    for (const ad of result.ads) {
      const data = {
        pageName: ad.pageName,
        bodies: ad.bodies,
        titles: ad.titles,
        descriptions: ad.descriptions,
        captions: ad.captions,
        snapshotUrl: ad.snapshotUrl,
        publisherPlatforms: ad.publisherPlatforms,
        languages: ad.languages,
        countries: source.countries,
        deliveryStart: ad.deliveryStart,
        deliveryStop: ad.deliveryStop,
        lastSeenAt: now,
      };
      await tx.competitorAd.upsert({
        where: {
          competitorId_platform_externalId: {
            competitorId: source.competitorId,
            platform: "meta",
            externalId: ad.externalId,
          },
        },
        create: {
          ...data,
          organizationId,
          brandId: source.brandId,
          competitorId: source.competitorId,
          platform: "meta",
          source: sourceName,
          externalId: ad.externalId,
          firstSeenAt: now,
        },
        update: data,
      });
    }
    const fresh = result.ads.filter((ad) => !known.has(ad.externalId)).length;
    await tx.competitorAdSource.update({
      where: { id: source.id },
      data: {
        lastSyncAt: now,
        lastStatus: `${result.ads.length} ad${result.ads.length === 1 ? "" : "s"}, ${fresh} new`,
      },
    });
    await recordUsage(tx, organizationId, {
      meter: AD_LIBRARY_CALL,
      quantity: Math.max(1, result.rawPages.length),
      provider: library.kind,
      jobRunId: ctx.jobRunId,
    });
    // The first sync finds every existing ad; only later syncs report genuinely new ones.
    if (fresh > 0 && source.lastSyncAt) {
      await notifyMembers(
        tx,
        organizationId,
        {
          kind: "competitor.ads_new",
          title: `${source.competitor.name} started ${fresh} new ad${fresh === 1 ? "" : "s"}`,
          body: `Seen in the ${library.label} for ${source.countries.join(", ")}.`,
          link: `brands/${source.brandId}/ads/competitors/${source.competitorId}`,
          sourceId: ctx.jobRunId,
        },
        { brandId: source.brandId },
      );
    }
    return { status: "synced", ads: result.ads.length, new: fresh };
  });
});

/** Queues a sync for every due source; each is claimed in its tenant so a repeated tick queues nothing twice. */
export async function dispatchDueAdSyncs(queue: JobQueue, log: Logger, now = new Date()) {
  const due = await withScheduler((tx) =>
    tx.competitorAdSource.findMany({
      where: { isActive: true, nextSyncAt: { lte: now } },
      select: { id: true, organizationId: true, nextSyncAt: true },
      orderBy: { nextSyncAt: "asc" },
      take: MAX_SOURCES_PER_TICK,
    }),
  );
  let dispatched = 0;
  for (const source of due) {
    const claimed = await withTenant(source.organizationId, (tx) =>
      tx.competitorAdSource.updateMany({
        where: { id: source.id, isActive: true, nextSyncAt: { lte: now } },
        data: { nextSyncAt: new Date(now.getTime() + SYNC_INTERVAL_MS) },
      }),
    );
    if (claimed.count === 0) continue;
    await enqueueJob(
      queue,
      syncCompetitorAdsJob,
      { sourceId: source.id },
      {
        organizationId: source.organizationId,
        idempotencyKey: `${source.id}:schedule:${source.nextSyncAt.toISOString()}`,
      },
    );
    dispatched += 1;
  }
  if (dispatched > 0) log.info({ dispatched }, "competitor ad syncs dispatched");
  return { dispatched };
}

/** Every 15 minutes, UTC. Each source is read once a day. */
export function adSyncDispatcher(queue: JobQueue): SystemJobRegistration {
  return registerSystemJob(
    { name: "ads.dispatch-competitor-syncs", cron: "*/15 * * * *", timeoutSeconds: 300 },
    async (log) => {
      await dispatchDueAdSyncs(queue, log);
    },
  );
}
