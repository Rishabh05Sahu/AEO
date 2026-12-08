/** ADV-09..16: totals and derived metrics. Derived values are null when their denominator is 0. */

export interface DayTotals {
  campaign: string;
  day: Date;
  impressions: number;
  clicks: number;
  costMicros: bigint;
  conversions: number;
  conversionValue: number | null;
}

export interface CampaignMetrics {
  campaign: string;
  impressions: number;
  clicks: number;
  /** In account currency units (from exact micros). */
  cost: number;
  conversions: number;
  conversionValue: number | null;
  ctr: number | null;
  cpc: number | null;
  cpm: number | null;
  cpa: number | null;
  roas: number | null;
}

const ratio = (a: number, b: number, scale = 1) => (b > 0 ? Math.round((a / b) * scale * 10_000) / 10_000 : null);

export function summarize(campaign: string, days: DayTotals[]): CampaignMetrics {
  const impressions = days.reduce((s, d) => s + d.impressions, 0);
  const clicks = days.reduce((s, d) => s + d.clicks, 0);
  const micros = days.reduce((s, d) => s + d.costMicros, 0n);
  const cost = Number(micros) / 1_000_000;
  const conversions = Math.round(days.reduce((s, d) => s + d.conversions, 0) * 100) / 100;
  const valued = days.filter((d) => d.conversionValue !== null);
  const conversionValue = valued.length
    ? Math.round(valued.reduce((s, d) => s + d.conversionValue!, 0) * 100) / 100
    : null;
  return {
    campaign,
    impressions,
    clicks,
    cost: Math.round(cost * 100) / 100,
    conversions,
    conversionValue,
    ctr: ratio(clicks, impressions),
    cpc: ratio(cost, clicks),
    cpm: ratio(cost, impressions, 1000),
    cpa: ratio(cost, conversions),
    roas: conversionValue === null ? null : ratio(conversionValue, cost),
  };
}

/** Per-campaign metrics plus an account total (campaign "All campaigns"). */
export function byCampaign(days: DayTotals[]): { campaigns: CampaignMetrics[]; total: CampaignMetrics } {
  const groups = new Map<string, DayTotals[]>();
  for (const d of days) groups.set(d.campaign, [...(groups.get(d.campaign) ?? []), d]);
  const campaigns = [...groups].map(([name, rows]) => summarize(name, rows)).sort((a, b) => b.cost - a.cost);
  return { campaigns, total: summarize("All campaigns", days) };
}
