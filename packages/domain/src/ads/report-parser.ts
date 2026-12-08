import { parseDelimited } from "../sheets/csv";

export interface ReportRow {
  campaign: string;
  /** YYYY-MM-DD */
  day: string;
  impressions: number;
  clicks: number;
  costMicros: bigint;
  conversions: string;
  conversionValue: string | null;
}

/**
 * Column names in Google Ads, Meta Ads Manager and LinkedIn Campaign Manager campaign exports
 * (lower-cased). A report must break results down by day.
 */
const COLUMNS = {
  campaign: ["campaign", "campaign name"],
  day: ["day", "date", "reporting starts", "start date (in utc)", "start date"],
  impressions: ["impressions", "impr.", "impr"],
  clicks: ["clicks", "link clicks", "clicks (all)"],
  cost: [
    "cost",
    "amount spent",
    "total spent",
    "spend",
    "amount spent (usd)",
    "amount spent (eur)",
    "amount spent (gbp)",
  ],
  conversions: ["conversions", "results", "purchases", "leads"],
  conversionValue: [
    "conv. value",
    "conversion value",
    "all conv. value",
    "purchases conversion value",
    "conversion value (usd)",
  ],
} as const;
type Field = keyof typeof COLUMNS;
const REQUIRED: Field[] = ["campaign", "day", "impressions", "clicks", "cost"];

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

/** ISO (2026-11-30), "Nov 30, 2026" and US M/D/YYYY (Google Ads and LinkedIn US exports). */
export function parseDay(value: string): string | null {
  const v = value.trim();
  let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(v);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = /^([A-Za-z]{3})[a-z]*\.? (\d{1,2}), (\d{4})$/.exec(v);
  if (m && MONTHS.includes(m[1]!.toLowerCase())) {
    return `${m[3]}-${String(MONTHS.indexOf(m[1]!.toLowerCase()) + 1).padStart(2, "0")}-${m[2]!.padStart(2, "0")}`;
  }
  m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(v);
  if (m && Number(m[1]) <= 12) return `${m[3]}-${m[1]!.padStart(2, "0")}-${m[2]!.padStart(2, "0")}`;
  return null;
}

/** "1,234.56", "$1,234.56", "--" → a plain decimal string ("--" and empty mean 0). */
export function plainNumber(value: string): string | null {
  const v = value.replace(/[\s$€£¥,]|[A-Z]{3}$/g, "");
  if (v === "" || v === "--" || v === "-") return "0";
  return /^\d+(\.\d+)?$/.test(v) ? v : null;
}

/** Exact decimal → micros (6 decimal places), no floating point. */
export function toMicros(decimal: string): bigint {
  const [whole, fraction = ""] = decimal.split(".");
  return BigInt(whole!) * 1_000_000n + BigInt((fraction + "000000").slice(0, 6));
}

/** Finds the header line (exports often start with title lines), maps columns, and validates every row. */
export function parseAdReport(text: string): { rows: ReportRow[]; problems: string[] } {
  const lines = parseDelimited(text);
  const headerIndex = lines.findIndex((l) => {
    const cells = l.map((c) => c.toLowerCase());
    return COLUMNS.campaign.some((n) => cells.includes(n)) && COLUMNS.day.some((n) => cells.includes(n));
  });
  if (headerIndex < 0)
    return {
      rows: [],
      problems: ["No header with a campaign and a day column. Export the report broken down by day."],
    };
  const header = lines[headerIndex]!.map((c) => c.toLowerCase());
  const index = Object.fromEntries(
    (Object.keys(COLUMNS) as Field[]).map((field) => [
      field,
      header.findIndex((h) => (COLUMNS[field] as readonly string[]).includes(h)),
    ]),
  ) as Record<Field, number>;
  const missing = REQUIRED.filter((f) => index[f] < 0);
  if (missing.length) return { rows: [], problems: [`Missing columns: ${missing.join(", ")}`] };

  const rows: ReportRow[] = [];
  const problems: string[] = [];
  lines.slice(headerIndex + 1).forEach((line, i) => {
    const get = (f: Field) => (index[f] >= 0 ? (line[index[f]] ?? "") : "");
    const campaign = get("campaign").trim();
    if (!campaign || /^total/i.test(campaign) || /^total/i.test(line[0] ?? "")) return;
    const day = parseDay(get("day"));
    const numbers = (["impressions", "clicks", "cost", "conversions"] as const).map((f) =>
      plainNumber(index[f] >= 0 ? get(f) : "0"),
    );
    const value = index.conversionValue >= 0 ? plainNumber(get("conversionValue")) : "none";
    if (!day || numbers.some((n) => n === null) || value === null) {
      if (problems.length < 10) problems.push(`Line ${headerIndex + i + 2}: unreadable date or number`);
      return;
    }
    const [impressions, clicks, cost, conversions] = numbers as string[];
    rows.push({
      campaign: campaign.slice(0, 200),
      day,
      impressions: Math.round(Number(impressions)),
      clicks: Math.round(Number(clicks)),
      costMicros: toMicros(cost!),
      conversions: conversions!,
      conversionValue: value === "none" ? null : value,
    });
  });
  return { rows, problems };
}
