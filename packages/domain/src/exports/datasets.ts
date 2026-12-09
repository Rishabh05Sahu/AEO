/**
 * A14 BI export: flat, daily rows that Looker Studio, Power BI and Google Sheets can chart
 * without further modelling. Pure; one row per day and dimension combination, UTC dates.
 */
export const EXPORT_DATASETS = ["results", "visibility"] as const;
export type ExportDataset = (typeof EXPORT_DATASETS)[number];
export const EXPORT_VERSION = "export-v1";

const day = (d: Date) => d.toISOString().slice(0, 10);
const micros = (m: bigint) => {
  const sign = m < 0n ? "-" : "";
  const abs = m < 0n ? -m : m;
  return `${sign}${abs / 1_000_000n}.${String((abs % 1_000_000n) / 10_000n).padStart(2, "0")}`;
};

export interface ExportVisit {
  startedAt: Date;
  channel: string;
  aiEngine: string | null;
}
export interface ExportLead {
  createdAt: Date;
  channel: string;
  aiEngine: string | null;
}
export interface ExportOrder {
  orderedAt: Date;
  channel: string;
  aiEngine: string | null;
  currency: string;
  totalMicros: bigint;
}

export const RESULTS_COLUMNS = [
  "date",
  "brand",
  "channel",
  "ai_engine",
  "visits",
  "leads",
  "orders",
  "revenue",
  "currency",
];

/**
 * Visits, leads, orders and revenue per day, channel and AI engine. Revenue of several currencies
 * on one key becomes one row per extra currency (with zero visits and leads), never a sum.
 */
export function buildResultRows(
  brand: string,
  input: { visits: ExportVisit[]; leads: ExportLead[]; orders: ExportOrder[] },
): string[][] {
  interface Row {
    date: string;
    channel: string;
    engine: string;
    visits: number;
    leads: number;
    orders: Map<string, { count: number; micros: bigint }>;
  }
  const rows = new Map<string, Row>();
  const row = (at: Date, channel: string, engine: string | null) => {
    const k = `${day(at)}|${channel}|${engine ?? ""}`;
    let r = rows.get(k);
    if (!r) {
      r = { date: day(at), channel, engine: engine ?? "", visits: 0, leads: 0, orders: new Map() };
      rows.set(k, r);
    }
    return r;
  };
  for (const v of input.visits) row(v.startedAt, v.channel, v.aiEngine).visits++;
  for (const l of input.leads) row(l.createdAt, l.channel, l.aiEngine).leads++;
  for (const o of input.orders) {
    const r = row(o.orderedAt, o.channel, o.aiEngine);
    const c = r.orders.get(o.currency) ?? { count: 0, micros: 0n };
    c.count++;
    c.micros += o.totalMicros;
    r.orders.set(o.currency, c);
  }
  const out: string[][] = [];
  const sorted = [...rows.values()].sort(
    (a, b) => a.date.localeCompare(b.date) || a.channel.localeCompare(b.channel) || a.engine.localeCompare(b.engine),
  );
  for (const r of sorted) {
    const currencies = [...r.orders.entries()].sort(([a], [b]) => a.localeCompare(b));
    const [first, ...rest] = currencies;
    out.push([
      r.date,
      brand,
      r.channel,
      r.engine,
      String(r.visits),
      String(r.leads),
      String(first?.[1].count ?? 0),
      first ? micros(first[1].micros) : "0.00",
      first?.[0] ?? "",
    ]);
    for (const [currency, c] of rest)
      out.push([r.date, brand, r.channel, r.engine, "0", "0", String(c.count), micros(c.micros), currency]);
  }
  return out;
}

export interface ExportSnapshot {
  collectedAt: Date;
  engine: string;
  /** The answer mentions the brand itself (not only competitors). */
  brandMentioned: boolean;
}

export const VISIBILITY_COLUMNS = ["date", "brand", "engine", "answers", "brand_mentioned", "mention_rate"];

/** AI answers collected and how many mention the brand, per day and engine. */
export function buildVisibilityRows(brand: string, snapshots: ExportSnapshot[]): string[][] {
  const rows = new Map<string, { date: string; engine: string; answers: number; mentioned: number }>();
  for (const s of snapshots) {
    const k = `${day(s.collectedAt)}|${s.engine}`;
    const r = rows.get(k) ?? { date: day(s.collectedAt), engine: s.engine, answers: 0, mentioned: 0 };
    r.answers++;
    if (s.brandMentioned) r.mentioned++;
    rows.set(k, r);
  }
  return [...rows.values()]
    .sort((a, b) => a.date.localeCompare(b.date) || a.engine.localeCompare(b.engine))
    .map((r) => [
      r.date,
      brand,
      r.engine,
      String(r.answers),
      String(r.mentioned),
      (r.mentioned / r.answers).toFixed(4),
    ]);
}

/** RFC 4180 CSV; cells that a spreadsheet would run as a formula are prefixed with a quote. */
export function toCsv(header: string[], rows: string[][]): string {
  const cell = (v: string) => {
    const safe = /^[=+\-@\t\r]/.test(v) && !/^-?\d+(\.\d+)?$/.test(v) ? `'${v}` : v;
    return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
  };
  return [header, ...rows].map((r) => r.map(cell).join(",")).join("\r\n") + "\r\n";
}
