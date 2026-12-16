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
import { cmsHttp } from "../../content/cms/default-http";
import { fetchSpendDays, type SpendDay } from "./platforms";
import { AdsApiError, SPEND_LABEL, SPEND_PLATFORMS, spendAppConfig, type SpendPlatform } from "./providers";
import { spendTokenFor } from "./token-store";

const DAY_MS = 86_400_000;
const LOOKBACK_DAYS = 28;
const isoDay = (d: Date) => d.toISOString().slice(0, 10);

export const spendSyncJob = defineJob({
  name: "ads.sync-spend",
  input: z.object({ accountId: z.uuid() }),
  retryLimit: 3,
  retryDelaySeconds: 300,
  timeoutSeconds: 600,
  concurrency: 2,
});

/** Campaigns with the same name on the same day are added together (one row per campaign and day). */
function merge(days: SpendDay[]): SpendDay[] {
  const byKey = new Map<string, SpendDay>();
  for (const d of days) {
    const key = `${d.campaign}\u0000${d.day}`;
    const prev = byKey.get(key);
    if (!prev) byKey.set(key, { ...d });
    else
      byKey.set(key, {
        ...prev,
        impressions: prev.impressions + d.impressions,
        clicks: prev.clicks + d.clicks,
        costMicros: prev.costMicros + d.costMicros,
        conversions: (Number(prev.conversions) + Number(d.conversions)).toFixed(2),
        conversionValue:
          prev.conversionValue === null && d.conversionValue === null
            ? null
            : (Number(prev.conversionValue ?? 0) + Number(d.conversionValue ?? 0)).toFixed(2),
      });
  }
  return [...byKey.values()];
}

/**
 * C3.1 / C3.4: the last 28 days of a linked Google Ads or LinkedIn Ads account replace the
 * stored days (platforms restate recent days), exactly like a report upload, so the Ads tab,
 * recommendations and Results use them unchanged.
 */
export const spendSyncRegistration = registerJob(spendSyncJob, async ({ organizationId, input }) => {
  const account = await withTenant(organizationId, (tx) =>
    tx.adAccount.findFirst({ where: { id: input.accountId, source: "api", platform: { in: [...SPEND_PLATFORMS] } } }),
  );
  if (!account?.externalId || !account.connectionId) return { status: "not a linked account" };
  const platform = account.platform as SpendPlatform;
  const app = spendAppConfig(platform);
  if (!app) throw new NonRetryableJobError(`${SPEND_LABEL[platform]} is not configured on this server`);
  const now = new Date();
  const since = isoDay(new Date(now.getTime() - LOOKBACK_DAYS * DAY_MS));
  const until = isoDay(now);
  let days: SpendDay[];
  try {
    const http = cmsHttp();
    const token = await spendTokenFor(platform, organizationId, account.connectionId, http);
    days = merge(await fetchSpendDays(platform, http, token, app, account.externalId, since, until));
  } catch (error) {
    if (error instanceof AdsApiError && !error.retryable) {
      await withTenant(organizationId, (tx) =>
        tx.adAccount.update({ where: { id: account.id }, data: { syncError: error.message } }),
      );
      throw new NonRetryableJobError(error.message);
    }
    throw error;
  }
  const range = { gte: new Date(`${since}T00:00:00Z`), lte: new Date(`${until}T00:00:00Z`) };
  await withTenant(organizationId, async (tx) => {
    const record = await tx.adImport.create({
      data: {
        organizationId,
        accountId: account.id,
        filename: `${SPEND_LABEL[platform]} API sync`,
        rows: days.length,
        periodStart: range.gte,
        periodEnd: range.lte,
      },
    });
    await tx.adCampaignDay.deleteMany({ where: { accountId: account.id, day: range } });
    if (days.length)
      await tx.adCampaignDay.createMany({
        data: days.map((d) => ({
          organizationId,
          accountId: account.id,
          importId: record.id,
          campaign: d.campaign.slice(0, 300),
          day: new Date(`${d.day}T00:00:00Z`),
          impressions: d.impressions,
          clicks: d.clicks,
          costMicros: d.costMicros,
          conversions: d.conversions,
          conversionValue: d.conversionValue,
        })),
      });
    await tx.adAccount.update({ where: { id: account.id }, data: { lastSyncedAt: now, syncError: null } });
  });
  return { status: "synced", days: days.length };
});

/** Daily 03:45 UTC: every linked Google Ads and LinkedIn account. */
export function spendSyncDispatcher(queue: JobQueue) {
  return registerSystemJob(
    { name: "ads.dispatch-spend-syncs", cron: "45 3 * * *", timeoutSeconds: 300 },
    async (log) => {
      const accounts = await withScheduler((tx) =>
        tx.adAccount.findMany({
          where: { platform: { in: [...SPEND_PLATFORMS] }, source: "api", connection: { secret: { not: null } } },
          select: { id: true, organizationId: true },
          take: 5000,
        }),
      );
      const day = isoDay(new Date());
      for (const a of accounts)
        await enqueueJob(
          queue,
          spendSyncJob,
          { accountId: a.id },
          { organizationId: a.organizationId, idempotencyKey: `${a.id}:daily:${day}` },
        );
      if (accounts.length) log.info({ accounts: accounts.length }, "ad spend syncs dispatched");
    },
  );
}
