import { withTenant, type Tx } from "@acknowleg/db";
import { assertPermission, type TenantContext } from "@acknowleg/tenancy";
import { requireBrand } from "../brands/brand.service";
import { CONNECTION_REQUIREMENTS, getAdsWriter } from "./ads-writer";
import { WINDOW_DAYS } from "./ads.schema";
import { byCampaign, type DayTotals } from "./metrics";
import { ADS_RULES_VERSION, recommend } from "./recommendations";

const DAY = 86_400_000;

/** Current and previous windows ending on the account's latest imported day (data may be days old). */
async function windows(tx: Tx, accountId: string) {
  const latest = await tx.adCampaignDay.findFirst({
    where: { accountId },
    orderBy: { day: "desc" },
    select: { day: true },
  });
  if (!latest) return null;
  const end = latest.day.getTime();
  const rows = await tx.adCampaignDay.findMany({
    where: { accountId, day: { gt: new Date(end - 2 * WINDOW_DAYS * DAY), lte: latest.day } },
  });
  const toTotals = (r: (typeof rows)[number]): DayTotals => ({
    campaign: r.campaign,
    day: r.day,
    impressions: r.impressions,
    clicks: r.clicks,
    costMicros: r.costMicros,
    conversions: Number(r.conversions),
    conversionValue: r.conversionValue === null ? null : Number(r.conversionValue),
  });
  const split = end - WINDOW_DAYS * DAY;
  return {
    from: new Date(split + DAY),
    to: latest.day,
    current: byCampaign(rows.filter((r) => r.day.getTime() > split).map(toTotals)),
    previous: byCampaign(rows.filter((r) => r.day.getTime() <= split).map(toTotals)).campaigns,
  };
}

export async function accountRecommendations(tx: Tx, accountId: string) {
  const w = await windows(tx, accountId);
  return w ? recommend(w.current, w.previous, WINDOW_DAYS) : [];
}

/** ADV-05..21: accounts, the selected account's metrics, rule-based recommendations, changes and imports. */
export async function getAds(ctx: TenantContext, brandId: string, accountId?: string) {
  assertPermission(ctx, "brand:read");
  return withTenant(ctx.organizationId, async (tx) => {
    await requireBrand(tx, ctx, brandId);
    const accounts = await tx.adAccount.findMany({ where: { brandId }, orderBy: { createdAt: "asc" } });
    const account = accounts.find((a) => a.id === accountId) ?? accounts[0] ?? null;
    if (!account)
      return {
        accounts,
        account: null,
        rulesVersion: ADS_RULES_VERSION,
        requirements: CONNECTION_REQUIREMENTS,
        canExecute: false,
        window: null,
        metrics: null,
        recommendations: [],
        changes: [],
        imports: [],
      };
    const [w, changes, imports] = await Promise.all([
      windows(tx, account.id),
      tx.adChangeRequest.findMany({ where: { accountId: account.id }, orderBy: { createdAt: "desc" }, take: 30 }),
      tx.adImport.findMany({ where: { accountId: account.id }, orderBy: { createdAt: "desc" }, take: 10 }),
    ]);
    return {
      accounts,
      account,
      rulesVersion: ADS_RULES_VERSION,
      requirements: CONNECTION_REQUIREMENTS,
      canExecute: getAdsWriter(account.platform) !== null,
      window: w ? { from: w.from, to: w.to, days: WINDOW_DAYS } : null,
      metrics: w?.current ?? null,
      recommendations: w ? recommend(w.current, w.previous, WINDOW_DAYS) : [],
      changes,
      imports,
    };
  });
}
