import { isUuid, notFound, validationFailed } from "@acknowleg/core";
import { withTenant, type Tx } from "@acknowleg/db";
import { enqueueJob, type JobQueue } from "@acknowleg/jobs";
import { getStorage, tenantKey } from "@acknowleg/storage";
import { assertPermission, type TenantContext } from "@acknowleg/tenancy";
import { recordAudit } from "../audit";
import { requireBrand } from "../brands/brand.service";
import { parseInput } from "../shared/parse-input";
import { getAdLibrary } from "./ad-library/registry";
import { competitorAdInsights } from "./competitor-ad-insights";
import {
  adSourceInputSchema,
  COMPETITOR_ADS_RULES_VERSION,
  manualAdInputSchema,
  MAX_SCREENSHOT_BYTES,
  sniffImageType,
  syncCompetitorAdsJob,
} from "./competitor-ads.schema";
import { libraryLinks } from "./library-links";

const SYNC_DEDUPE_MS = 60_000;
const MAX_LISTED_ADS = 200;

async function requireCompetitor(tx: Tx, ctx: TenantContext, brandId: string, competitorId: string) {
  await requireBrand(tx, ctx, brandId);
  const competitor = isUuid(competitorId)
    ? await tx.competitor.findFirst({
        where: { id: competitorId, brandId },
        select: { id: true, name: true, domain: true },
      })
    : null;
  if (!competitor) throw notFound("Competitor");
  return competitor;
}

const insightFields = {
  id: true,
  source: true,
  platform: true,
  titles: true,
  captions: true,
  linkUrl: true,
  publisherPlatforms: true,
  languages: true,
  deliveryStart: true,
  deliveryStop: true,
  firstSeenAt: true,
} as const;

/** ADV-08: every competitor of the brand with its ad counts and source status. */
export async function getCompetitorAdsOverview(ctx: TenantContext, brandId: string) {
  assertPermission(ctx, "brand:read");
  return withTenant(ctx.organizationId, async (tx) => {
    await requireBrand(tx, ctx, brandId);
    const [competitors, ads] = await Promise.all([
      tx.competitor.findMany({
        where: { brandId },
        orderBy: { name: "asc" },
        select: {
          id: true,
          name: true,
          adSources: { select: { platform: true, lastSyncAt: true, lastStatus: true, isActive: true } },
        },
      }),
      tx.competitorAd.findMany({ where: { brandId }, select: { ...insightFields, competitorId: true } }),
    ]);
    const now = new Date();
    return {
      libraryConfigured: getAdLibrary() !== null,
      rulesVersion: COMPETITOR_ADS_RULES_VERSION,
      competitors: competitors.map((c) => {
        const insights = competitorAdInsights(
          ads.filter((ad) => ad.competitorId === c.id),
          now,
        );
        return {
          id: c.id,
          name: c.name,
          source: c.adSources[0] ?? null,
          total: insights.total,
          active: insights.active.length,
          new7: insights.new7.length,
          longRunning: insights.longRunning.length,
        };
      }),
    };
  });
}

/** ADV-08: one competitor's ads (newest first), insights, library links and source settings. */
export async function getCompetitorAds(
  ctx: TenantContext,
  brandId: string,
  competitorId: string,
  filter: { platform?: string; source?: string; country?: string } = {},
) {
  assertPermission(ctx, "brand:read");
  return withTenant(ctx.organizationId, async (tx) => {
    const competitor = await requireCompetitor(tx, ctx, brandId, competitorId);
    const [source, ads] = await Promise.all([
      tx.competitorAdSource.findUnique({
        where: { competitorId_platform: { competitorId: competitor.id, platform: "meta" } },
      }),
      tx.competitorAd.findMany({
        where: { competitorId: competitor.id },
        orderBy: [{ firstSeenAt: "desc" }, { id: "desc" }],
        take: MAX_LISTED_ADS,
      }),
    ]);
    const capturers = await tx.membership.findMany({
      where: {
        organizationId: ctx.organizationId,
        userId: { in: [...new Set(ads.map((ad) => ad.capturedById).filter((id): id is string => !!id))] },
      },
      select: { userId: true, user: { select: { name: true } } },
    });
    const capturerName = new Map(capturers.map((m) => [m.userId, m.user.name]));
    const visible = ads.filter(
      (ad) =>
        (!filter.platform || ad.platform === filter.platform) &&
        (!filter.source || (filter.source === "manual" ? ad.source === "manual" : ad.source !== "manual")),
    );
    return {
      competitor,
      libraryConfigured: getAdLibrary() !== null,
      rulesVersion: COMPETITOR_ADS_RULES_VERSION,
      source,
      insights: competitorAdInsights(ads),
      links: libraryLinks({
        name: competitor.name,
        domain: competitor.domain,
        pageIds: source?.pageIds ?? [],
        country: filter.country ?? "ALL",
      }),
      ads: visible.map((ad) => ({
        ...ad,
        hasScreenshot: ad.screenshotKey !== null,
        capturedBy: ad.capturedById ? (capturerName.get(ad.capturedById) ?? "a former member") : null,
      })),
    };
  });
}

/** Sets which Facebook pages and EU/UK countries are collected for a competitor, then syncs now. */
export async function saveAdSource(
  ctx: TenantContext,
  queue: JobQueue,
  brandId: string,
  competitorId: string,
  input: unknown,
) {
  assertPermission(ctx, "ads:write");
  const data = parseInput(adSourceInputSchema, input);
  const source = await withTenant(ctx.organizationId, async (tx) => {
    const competitor = await requireCompetitor(tx, ctx, brandId, competitorId);
    const saved = await tx.competitorAdSource.upsert({
      where: { competitorId_platform: { competitorId: competitor.id, platform: "meta" } },
      create: {
        organizationId: ctx.organizationId,
        brandId,
        competitorId: competitor.id,
        platform: "meta",
        pageIds: data.pageIds,
        countries: data.countries,
        nextSyncAt: new Date(),
        createdById: ctx.userId,
      },
      update: { pageIds: data.pageIds, countries: data.countries, isActive: true },
    });
    await recordAudit(tx, ctx, {
      action: "ads.competitor_source_saved",
      targetType: "competitor",
      targetId: competitor.id,
      metadata: { pageIds: data.pageIds.length, countries: data.countries },
    });
    return saved;
  });
  if (getAdLibrary()) await queueSync(ctx, queue, source.id);
  return source;
}

async function queueSync(ctx: TenantContext, queue: JobQueue, sourceId: string) {
  const bucket = Math.floor(Date.now() / SYNC_DEDUPE_MS);
  return enqueueJob(
    queue,
    syncCompetitorAdsJob,
    { sourceId },
    { organizationId: ctx.organizationId, createdById: ctx.userId, idempotencyKey: `${sourceId}:manual:${bucket}` },
  );
}

/** "Sync now" for a competitor's ad source. */
export async function requestAdSync(ctx: TenantContext, queue: JobQueue, brandId: string, competitorId: string) {
  assertPermission(ctx, "ads:write");
  if (!getAdLibrary()) throw validationFailed("The Meta Ad Library API is not configured");
  const source = await withTenant(ctx.organizationId, async (tx) => {
    const competitor = await requireCompetitor(tx, ctx, brandId, competitorId);
    return tx.competitorAdSource.findUnique({
      where: { competitorId_platform: { competitorId: competitor.id, platform: "meta" } },
    });
  });
  if (!source) throw validationFailed("Add the competitor's Facebook page first");
  const { jobRun } = await queueSync(ctx, queue, source.id);
  return jobRun;
}

/**
 * Saves an ad a member found in a public ad library (any market). An optional screenshot must be
 * a PNG, JPEG or WebP image, checked by its bytes rather than its name.
 */
export async function saveManualAd(
  ctx: TenantContext,
  brandId: string,
  competitorId: string,
  input: unknown,
  screenshot?: Uint8Array | null,
) {
  assertPermission(ctx, "ads:write");
  const data = parseInput(manualAdInputSchema, input);
  let screenshotType: string | null = null;
  if (screenshot && screenshot.length > 0) {
    if (screenshot.length > MAX_SCREENSHOT_BYTES) throw validationFailed("The screenshot is larger than 5 MB");
    screenshotType = sniffImageType(screenshot);
    if (!screenshotType) throw validationFailed("The screenshot must be a PNG, JPEG or WebP image");
  }
  return withTenant(ctx.organizationId, async (tx) => {
    const competitor = await requireCompetitor(tx, ctx, brandId, competitorId);
    const ad = await tx.competitorAd.create({
      data: {
        organizationId: ctx.organizationId,
        brandId,
        competitorId: competitor.id,
        platform: data.platform,
        source: "manual",
        bodies: data.body ? [data.body] : [],
        titles: data.headline ? [data.headline] : [],
        linkUrl: data.linkUrl ?? null,
        countries: data.country ? [data.country] : [],
        notes: data.notes ?? null,
        capturedById: ctx.userId,
      },
    });
    if (screenshot && screenshotType) {
      const key = tenantKey(ctx.organizationId, "competitor-ad-screenshots", `${ad.id}`);
      await getStorage().put(key, screenshot, screenshotType);
      await tx.competitorAd.update({ where: { id: ad.id }, data: { screenshotKey: key, screenshotType } });
    }
    await recordAudit(tx, ctx, {
      action: "ads.competitor_ad_saved",
      targetType: "competitor_ad",
      targetId: ad.id,
      metadata: { platform: data.platform, screenshot: screenshotType !== null },
    });
    return ad;
  });
}

/** Removes a manually saved ad (ads from an ad library are kept as collected). */
export async function deleteManualAd(ctx: TenantContext, brandId: string, adId: string) {
  assertPermission(ctx, "ads:write");
  return withTenant(ctx.organizationId, async (tx) => {
    await requireBrand(tx, ctx, brandId);
    const ad = isUuid(adId)
      ? await tx.competitorAd.findFirst({ where: { id: adId, brandId, source: "manual" } })
      : null;
    if (!ad) throw notFound("Saved ad");
    await tx.competitorAd.delete({ where: { id: ad.id } });
    if (ad.screenshotKey) await getStorage().delete(ad.screenshotKey);
    await recordAudit(tx, ctx, { action: "ads.competitor_ad_deleted", targetType: "competitor_ad", targetId: ad.id });
  });
}

/** The screenshot of a saved ad, for the authorized image route. */
export async function getCompetitorAdScreenshot(ctx: TenantContext, brandId: string, adId: string) {
  assertPermission(ctx, "brand:read");
  const ad = await withTenant(ctx.organizationId, async (tx) => {
    await requireBrand(tx, ctx, brandId);
    return isUuid(adId)
      ? tx.competitorAd.findFirst({
          where: { id: adId, brandId },
          select: { screenshotKey: true, screenshotType: true },
        })
      : null;
  });
  if (!ad?.screenshotKey || !ad.screenshotType) throw notFound("Screenshot");
  const body = await getStorage().get(ad.screenshotKey);
  if (!body) throw notFound("Screenshot");
  return { body, contentType: ad.screenshotType };
}

/** Recent competitor ads of the brand, as short excerpts, to pick as context for ad copy. */
export async function listContextAds(ctx: TenantContext, brandId: string, take = 30) {
  assertPermission(ctx, "brand:read");
  return withTenant(ctx.organizationId, async (tx) => {
    await requireBrand(tx, ctx, brandId);
    const ads = await tx.competitorAd.findMany({
      where: { brandId },
      orderBy: [{ firstSeenAt: "desc" }, { id: "desc" }],
      take,
      select: { id: true, titles: true, bodies: true, competitor: { select: { name: true } } },
    });
    return ads.map((ad) => ({
      id: ad.id,
      competitor: ad.competitor.name,
      excerpt: [ad.titles[0], ad.bodies[0]].filter(Boolean).join(" · ").slice(0, 140),
    }));
  });
}
