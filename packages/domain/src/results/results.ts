/**
 * RES-01 channel results: visits, leads and ad spend per source, with cost per lead and per won
 * lead where spend is known. Pure; the service loads the rows. Money stays in micros per currency
 * and is never added across currencies.
 */
export const RESULTS_VERSION = "results-v2";

export type PaidPlatform = "google_ads" | "meta" | "linkedin";

export interface VisitRow {
  channel: string;
  aiEngine: string | null;
  utmSource: string | null;
  referrerHost: string | null;
  /** C1.7: store steps the page reported in this visit (0 when it reports none). */
  cartAdds?: number;
  checkouts?: number;
}
export interface LeadRow {
  channel: string;
  aiEngine: string | null;
  status: string;
  sessionUtmSource: string | null;
  sessionReferrerHost: string | null;
}
/** A store order (ORD-01) with the source of the visit that led to it. Cancelled orders are skipped. */
export interface OrderRow {
  channel: string;
  aiEngine: string | null;
  utmSource: string | null;
  referrerHost: string | null;
  currency: string;
  totalMicros: bigint;
  cancelled: boolean;
}
export interface SpendRow {
  platform: string;
  currency: string;
  costMicros: bigint;
}

export interface ResultRow {
  /** Stable key, e.g. "ai:ChatGPT", "paid:meta", "search". */
  key: string;
  group: "ai" | "paid" | "organic" | "other";
  label: string;
  visits: number;
  /** C1.7: visits with an add-to-cart, and with a started checkout, reported by the page. */
  cartVisits: number;
  checkoutVisits: number;
  leads: number;
  /** Leads marked qualified or won. */
  qualified: number;
  won: number;
  /** Store orders and their revenue by currency (micros), from a connected store. */
  orders: number;
  revenue: Record<string, bigint>;
  /** Spend by currency (micros); empty for unpaid sources. */
  spend: Record<string, bigint>;
  /** Present only when spend is in one currency and there are leads. */
  costPerLeadMicros: bigint | null;
  costPerWonMicros: bigint | null;
  /** Spend per order, when spend is in one currency and there are orders. */
  costPerOrderMicros: bigint | null;
  currency: string | null;
}

const PLATFORM_LABEL: Record<PaidPlatform, string> = {
  google_ads: "Google Ads",
  meta: "Meta Ads",
  linkedin: "LinkedIn Ads",
};
const ORGANIC_LABEL: Record<string, string> = {
  search: "Search (organic)",
  social: "Social (organic)",
  email: "Email",
  referral: "Referral",
  direct: "Direct",
  unknown: "Not tracked",
};

/**
 * Which ad platform a paid visit came from, from utm_source or the referrer. Visits keep no click
 * ids, so a paid visit without either is "other paid".
 */
export function paidPlatform(utmSource: string | null, referrerHost: string | null): PaidPlatform | null {
  const text = `${utmSource ?? ""} ${referrerHost ?? ""}`.toLowerCase();
  if (/google|adwords|gads|youtube/.test(text)) return "google_ads";
  if (/facebook|(^|\W)fb(\W|$)|meta|instagram|(^|\W)ig(\W|$)/.test(text)) return "meta";
  if (/linkedin|lnkd/.test(text)) return "linkedin";
  return null;
}

function keyFor(channel: string, aiEngine: string | null, utmSource: string | null, referrerHost: string | null) {
  if (channel === "ai")
    return { key: `ai:${aiEngine ?? "Other"}`, group: "ai" as const, label: aiEngine ?? "Other AI" };
  if (channel === "paid") {
    const platform = paidPlatform(utmSource, referrerHost);
    return platform
      ? { key: `paid:${platform}`, group: "paid" as const, label: PLATFORM_LABEL[platform] }
      : { key: "paid:other", group: "paid" as const, label: "Other paid" };
  }
  return {
    key: channel,
    group: channel === "unknown" ? ("other" as const) : ("organic" as const),
    label: ORGANIC_LABEL[channel] ?? channel,
  };
}

const GROUP_ORDER = { ai: 0, paid: 1, organic: 2, other: 3 };

export function buildResults(input: { visits: VisitRow[]; leads: LeadRow[]; spend: SpendRow[]; orders?: OrderRow[] }): {
  rows: ResultRow[];
  totals: {
    visits: number;
    leads: number;
    aiLeads: number;
    orders: number;
    aiOrders: number;
    revenue: Record<string, bigint>;
    aiRevenue: Record<string, bigint>;
  };
} {
  const rows = new Map<string, ResultRow>();
  const row = (k: ReturnType<typeof keyFor>) => {
    let r = rows.get(k.key);
    if (!r) {
      r = {
        ...k,
        visits: 0,
        cartVisits: 0,
        checkoutVisits: 0,
        leads: 0,
        qualified: 0,
        won: 0,
        orders: 0,
        revenue: {},
        spend: {},
        costPerLeadMicros: null,
        costPerWonMicros: null,
        costPerOrderMicros: null,
        currency: null,
      };
      rows.set(k.key, r);
    }
    return r;
  };
  for (const v of input.visits) {
    const r = row(keyFor(v.channel, v.aiEngine, v.utmSource, v.referrerHost));
    r.visits++;
    if ((v.cartAdds ?? 0) > 0) r.cartVisits++;
    if ((v.checkouts ?? 0) > 0) r.checkoutVisits++;
  }
  for (const l of input.leads) {
    if (l.status === "spam") continue;
    const r = row(keyFor(l.channel, l.aiEngine, l.sessionUtmSource, l.sessionReferrerHost));
    r.leads++;
    if (l.status === "qualified" || l.status === "won") r.qualified++;
    if (l.status === "won") r.won++;
  }
  const revenue: Record<string, bigint> = {};
  const aiRevenue: Record<string, bigint> = {};
  for (const o of input.orders ?? []) {
    if (o.cancelled) continue;
    const r = row(keyFor(o.channel, o.aiEngine, o.utmSource, o.referrerHost));
    r.orders++;
    r.revenue[o.currency] = (r.revenue[o.currency] ?? 0n) + o.totalMicros;
    revenue[o.currency] = (revenue[o.currency] ?? 0n) + o.totalMicros;
    if (r.group === "ai") aiRevenue[o.currency] = (aiRevenue[o.currency] ?? 0n) + o.totalMicros;
  }
  for (const s of input.spend) {
    // Ads inside an assistant are AI traffic (channel rules v2): their spend joins that row.
    if (s.platform === "chatgpt_ads") {
      const r = row({ key: "ai:ChatGPT Ads", group: "ai", label: "ChatGPT Ads" });
      r.spend[s.currency] = (r.spend[s.currency] ?? 0n) + s.costMicros;
      continue;
    }
    const platform = s.platform as PaidPlatform;
    if (!(platform in PLATFORM_LABEL)) continue;
    const r = row({ key: `paid:${platform}`, group: "paid", label: PLATFORM_LABEL[platform] });
    r.spend[s.currency] = (r.spend[s.currency] ?? 0n) + s.costMicros;
  }
  for (const r of rows.values()) {
    const currencies = Object.keys(r.spend);
    if (currencies.length !== 1) continue;
    const currency = currencies[0]!;
    const total = r.spend[currency]!;
    r.currency = currency;
    r.costPerLeadMicros = r.leads > 0 ? total / BigInt(r.leads) : null;
    r.costPerWonMicros = r.won > 0 ? total / BigInt(r.won) : null;
    r.costPerOrderMicros = r.orders > 0 ? total / BigInt(r.orders) : null;
  }
  const sorted = [...rows.values()].sort(
    (a, b) =>
      GROUP_ORDER[a.group] - GROUP_ORDER[b.group] || b.orders - a.orders || b.leads - a.leads || b.visits - a.visits,
  );
  return {
    rows: sorted,
    totals: {
      visits: input.visits.length,
      leads: sorted.reduce((n, r) => n + r.leads, 0),
      aiLeads: sorted.filter((r) => r.group === "ai").reduce((n, r) => n + r.leads, 0),
      orders: sorted.reduce((n, r) => n + r.orders, 0),
      aiOrders: sorted.filter((r) => r.group === "ai").reduce((n, r) => n + r.orders, 0),
      revenue,
      aiRevenue,
    },
  };
}
