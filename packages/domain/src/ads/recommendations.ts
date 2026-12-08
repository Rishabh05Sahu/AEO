import type { CampaignMetrics } from "./metrics";

/** Bump when a rule or threshold changes; shown with every recommendation. */
export const ADS_RULES_VERSION = "ads-rules-v1";

export interface AdRecommendation {
  key: string;
  campaign: string;
  kind: "fix_or_pause" | "scale_winner" | "refresh_creative" | "rising_cpa";
  priority: "high" | "medium";
  title: string;
  /** The rule and the measured numbers. */
  reason: string;
  /** For scale_winner: a proposed daily budget multiplier. */
  budgetMultiplier?: number;
}

const money = (v: number) => v.toFixed(2);
const pct = (v: number) => `${(v * 100).toFixed(2)}%`;

/**
 * ADV-17/18 (rules, labelled; no AI): over the current window, compared with the account and the
 * previous window of the same length.
 */
export function recommend(
  current: { campaigns: CampaignMetrics[]; total: CampaignMetrics },
  previous: CampaignMetrics[],
  days: number,
): AdRecommendation[] {
  const out: AdRecommendation[] = [];
  const { total } = current;
  for (const c of current.campaigns) {
    if (c.clicks >= 50 && c.conversions === 0 && total.cost > 0 && c.cost >= 0.1 * total.cost) {
      out.push({
        key: `fix:${c.campaign}`,
        campaign: c.campaign,
        kind: "fix_or_pause",
        priority: "high",
        title: `“${c.campaign}” spent ${money(c.cost)} with no conversions`,
        reason: `${c.clicks} clicks and 0 conversions in ${days} days; ${pct(c.cost / total.cost)} of account spend. Check tracking and landing page, or pause.`,
      });
    }
    const before = previous.find((p) => p.campaign === c.campaign);
    const rising = Boolean(
      before?.cpa && c.cpa && before.conversions >= 5 && c.conversions >= 5 && c.cpa >= 1.3 * before.cpa,
    );
    // Never suggest more budget while CPA is climbing, even if it is still below the account average.
    if (!rising && c.conversions >= 5 && c.cpa !== null && total.cpa !== null && c.cpa <= 0.7 * total.cpa) {
      out.push({
        key: `scale:${c.campaign}`,
        campaign: c.campaign,
        kind: "scale_winner",
        priority: "medium",
        title: `Scale “${c.campaign}”: CPA ${money(c.cpa)} vs account ${money(total.cpa)}`,
        reason: `${c.conversions} conversions in ${days} days at a CPA at least 30% below the account average. Suggested: +20% daily budget, then re-check CPA.`,
        budgetMultiplier: 1.2,
      });
    }
    if (c.impressions >= 1000 && c.ctr !== null && total.ctr !== null && c.ctr < 0.5 * total.ctr) {
      out.push({
        key: `ctr:${c.campaign}`,
        campaign: c.campaign,
        kind: "refresh_creative",
        priority: "medium",
        title: `“${c.campaign}” has a low CTR (${pct(c.ctr)} vs ${pct(total.ctr)})`,
        reason: `${c.impressions} impressions in ${days} days with a CTR under half the account's. Refresh the ad copy or tighten targeting.`,
      });
    }
    if (rising && before?.cpa && c.cpa) {
      out.push({
        key: `cpa:${c.campaign}`,
        campaign: c.campaign,
        kind: "rising_cpa",
        priority: "high",
        title: `CPA of “${c.campaign}” rose ${Math.round((c.cpa / before.cpa - 1) * 100)}%`,
        reason: `CPA ${money(before.cpa)} → ${money(c.cpa)} over consecutive ${days}-day windows (${before.conversions} → ${c.conversions} conversions).`,
      });
    }
  }
  return out.sort((a, b) => (a.priority === b.priority ? 0 : a.priority === "high" ? -1 : 1));
}
