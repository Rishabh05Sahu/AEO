/**
 * C1.5 landing pages for AI visitors: which pages AI assistants send people to, and which of
 * them turn those visits into leads and orders. A lead or order counts toward the landing page of
 * the visit that produced it. Pure; ranked by conversions, then visits.
 */
export interface LandingVisit {
  landingPath: string;
}
export interface LandingOutcome {
  landingPath: string | null;
}
export interface LandingOrder extends LandingOutcome {
  currency: string;
  totalMicros: bigint;
}

export interface LandingPageRow {
  path: string;
  visits: number;
  leads: number;
  orders: number;
  revenue: Record<string, bigint>;
  /** (leads + orders) / visits, when there are visits; capped at 1. */
  conversionRate: number | null;
}

export const MAX_LANDING_PAGES = 20;

/** Paths compared without query strings, fragments or a trailing slash. */
export function normalizePath(path: string | null): string {
  if (!path) return "(unknown)";
  const clean = path.split(/[?#]/)[0]!.replace(/\/+$/, "");
  return clean === "" ? "/" : clean.slice(0, 300);
}

export function buildLandingPages(input: {
  visits: LandingVisit[];
  leads: LandingOutcome[];
  orders: LandingOrder[];
}): LandingPageRow[] {
  const rows = new Map<string, LandingPageRow>();
  const row = (path: string | null) => {
    const key = normalizePath(path);
    let r = rows.get(key);
    if (!r) {
      r = { path: key, visits: 0, leads: 0, orders: 0, revenue: {}, conversionRate: null };
      rows.set(key, r);
    }
    return r;
  };
  for (const v of input.visits) row(v.landingPath).visits++;
  for (const l of input.leads) row(l.landingPath).leads++;
  for (const o of input.orders) {
    const r = row(o.landingPath);
    r.orders++;
    r.revenue[o.currency] = (r.revenue[o.currency] ?? 0n) + o.totalMicros;
  }
  for (const r of rows.values()) r.conversionRate = r.visits > 0 ? Math.min(1, (r.leads + r.orders) / r.visits) : null;
  return [...rows.values()]
    .sort((a, b) => b.leads + b.orders - (a.leads + a.orders) || b.visits - a.visits || a.path.localeCompare(b.path))
    .slice(0, MAX_LANDING_PAGES);
}
