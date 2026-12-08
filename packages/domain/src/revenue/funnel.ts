import { ATTRIBUTION_CLASSES, type AttributionClass } from "./attribution";

/** Money per currency, as exact decimal strings; different currencies are never added together. */
export type Money = Record<string, string>;

export interface FunnelStage {
  leads: number;
  qualified: number;
  wonDeals: number;
  pipeline: Money;
  revenue: Money;
}

export interface CohortLead {
  stage: string;
  factClass: string | null;
  deals: { status: string; amount: string; currency: string }[];
}

/** Adds decimal strings exactly (cents as BigInt), keeping two decimals. */
export function addMoney(into: Money, currency: string, amount: string) {
  const cents = (v: string) => {
    const [whole, frac = ""] = v.split(".");
    return BigInt(whole || "0") * 100n + BigInt((frac + "00").slice(0, 2));
  };
  const total = cents(into[currency] ?? "0") + cents(amount);
  into[currency] = `${total / 100n}.${String(total % 100n).padStart(2, "0")}`;
}

/**
 * Leads created in the period, split by attribution class: how many qualified, the open pipeline
 * and won revenue of their deals. "all" counts every lead, AI-attributed or not, for scale.
 */
export function buildFunnel(leads: CohortLead[]) {
  const empty = (): FunnelStage => ({ leads: 0, qualified: 0, wonDeals: 0, pipeline: {}, revenue: {} });
  const byClass = Object.fromEntries(ATTRIBUTION_CLASSES.map((c) => [c, empty()])) as Record<
    AttributionClass,
    FunnelStage
  >;
  const all = empty();
  for (const lead of leads) {
    const targets = [
      all,
      ...(lead.factClass && lead.factClass in byClass ? [byClass[lead.factClass as AttributionClass]] : []),
    ];
    for (const t of targets) {
      t.leads += 1;
      if (lead.stage !== "lead" || lead.deals.length > 0) t.qualified += 1;
      for (const d of lead.deals) {
        if (d.status === "open") addMoney(t.pipeline, d.currency, d.amount);
        if (d.status === "won") {
          t.wonDeals += 1;
          addMoney(t.revenue, d.currency, d.amount);
        }
      }
    }
  }
  return { byClass, all };
}
