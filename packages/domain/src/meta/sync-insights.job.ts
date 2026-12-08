import { withScheduler, withTenant } from "@acknowleg/db";
import { enqueueJob, NonRetryableJobError, registerJob, registerSystemJob, type JobQueue } from "@acknowleg/jobs";
import { z } from "zod";
import { cmsHttp } from "../content/cms/default-http";
import { MetaError } from "./graph";
import { insightToDay, type InsightRow } from "./mapping";
import { metaSyncJob, SYNC_LOOKBACK_DAYS } from "./meta.schema";
import { metaGraphFor } from "./token-store";

const DAY_MS = 86_400_000;
const isoDay = (d: Date) => d.toISOString().slice(0, 10);
const insightSchema = z.object({
  campaign_name: z.string().nullish(),
  date_start: z.string(),
  spend: z.string().nullish(),
  impressions: z.string().nullish(),
  clicks: z.string().nullish(),
  actions: z.array(z.object({ action_type: z.string(), value: z.string() })).nullish(),
  action_values: z.array(z.object({ action_type: z.string(), value: z.string() })).nullish(),
});

/**
 * META-02: daily campaign spend, clicks and conversions from the Insights API for the last 28 days.
 * Each sync replaces those days (Meta restates recent days), exactly like a report import, so the
 * Ads tab, recommendations and Results use it unchanged.
 */
export const metaSyncRegistration = registerJob(metaSyncJob, async ({ organizationId, input }) => {
  const account = await withTenant(organizationId, (tx) =>
    tx.adAccount.findFirst({ where: { id: input.accountId, platform: "meta", source: "api" } }),
  );
  if (!account?.externalId || !account.connectionId) return { status: "not a linked Meta account" };
  const now = new Date();
  const since = isoDay(new Date(now.getTime() - SYNC_LOOKBACK_DAYS * DAY_MS));
  const until = isoDay(now);
  let rows: InsightRow[];
  try {
    const graph = await metaGraphFor(organizationId, account.connectionId, cmsHttp());
    const params = new URLSearchParams({
      level: "campaign",
      time_increment: "1",
      time_range: JSON.stringify({ since, until }),
      fields: "campaign_name,spend,impressions,clicks,actions,action_values",
      limit: "500",
    });
    rows = await graph.all(`/${account.externalId}/insights?${params.toString()}`, insightSchema, 40);
  } catch (error) {
    if (error instanceof MetaError && !error.retryable) {
      await withTenant(organizationId, (tx) =>
        tx.adAccount.update({ where: { id: account.id }, data: { syncError: error.message } }),
      );
      throw new NonRetryableJobError(error.message);
    }
    throw error;
  }
  const days = rows.map(insightToDay);
  await withTenant(organizationId, async (tx) => {
    const record = await tx.adImport.create({
      data: {
        organizationId,
        accountId: account.id,
        filename: "Meta Insights API sync",
        rows: days.length,
        periodStart: new Date(`${since}T00:00:00Z`),
        periodEnd: new Date(`${until}T00:00:00Z`),
      },
    });
    await tx.adCampaignDay.deleteMany({
      where: {
        accountId: account.id,
        day: { gte: new Date(`${since}T00:00:00Z`), lte: new Date(`${until}T00:00:00Z`) },
      },
    });
    if (days.length)
      await tx.adCampaignDay.createMany({
        data: days.map((d) => ({
          organizationId,
          accountId: account.id,
          importId: record.id,
          campaign: d.campaign,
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

/** Daily at 03:30 UTC: every linked Meta account is synced once. */
export function metaSyncDispatcher(queue: JobQueue) {
  return registerSystemJob({ name: "meta.dispatch-syncs", cron: "30 3 * * *", timeoutSeconds: 300 }, async (log) => {
    const accounts = await withScheduler((tx) =>
      tx.adAccount.findMany({
        where: { platform: "meta", source: "api", connection: { secret: { not: null } } },
        select: { id: true, organizationId: true },
        take: 5000,
      }),
    );
    const day = isoDay(new Date());
    for (const a of accounts)
      await enqueueJob(
        queue,
        metaSyncJob,
        { accountId: a.id },
        {
          organizationId: a.organizationId,
          idempotencyKey: `${a.id}:daily:${day}`,
        },
      );
    if (accounts.length) log.info({ accounts: accounts.length }, "meta syncs dispatched");
  });
}
