/** Reads a price from one line of page text (pure, deterministic). */

export type PriceKind = "paid" | "free" | "custom" | "unknown";
export type BillingPeriod = "month" | "year" | "one_time";

export interface ParsedPrice {
  kind: PriceKind;
  amount: number | null;
  currency: "USD" | "EUR" | "GBP" | null;
  period: BillingPeriod | null;
  /** e.g. "user" for "$10/user/month". */
  perUnit: string | null;
}

const CURRENCIES = { $: "USD", "€": "EUR", "£": "GBP" } as const;
const AMOUNT = /([$€£])\s?(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?\s?(k)?\b/i;
const MONTH = /(?:\/|\bper\s+|\ba\s+|\beach\s+)\s*(?:mo|mth|month)\b|\bmonthly\b/i;
const YEAR = /(?:\/|\bper\s+|\ba\s+|\beach\s+)\s*(?:yr|year)\b|\b(?:yearly|annually|annual)\b/i;
const ONE_TIME = /\bone[-\s]?time\b|\blifetime\b/i;
const UNIT = /(?:\/|\bper\s+)\s*(user|seat|member|editor|host|agent|node)s?\b/i;
const CUSTOM = /\bcontact\b|\bcustom\b|talk to (?:us|sales)|let'?s talk|get a quote|request (?:a )?quote/i;
/** A free price statement, not merely the word (a plan named "Free" appears in "Everything in Free"). */
const FREE = /^\s*(?:free|\$0)\b|\bfree (?:forever|for life|to start|plan|tier|trial)\b|\bfor free\b|\bno cost\b/i;

export function parsePrice(line: string): ParsedPrice {
  const match = AMOUNT.exec(line);
  const period: BillingPeriod | null = ONE_TIME.test(line)
    ? "one_time"
    : MONTH.test(line)
      ? "month"
      : YEAR.test(line)
        ? "year"
        : null;
  const perUnit = UNIT.exec(line)?.[1]?.toLowerCase() ?? null;

  if (match) {
    const whole = Number(match[2]!.replace(/,/g, ""));
    const cents = match[3] ? Number(match[3].padEnd(2, "0")) / 100 : 0;
    const amount = (whole + cents) * (match[4] ? 1000 : 1);
    const currency = CURRENCIES[match[1] as keyof typeof CURRENCIES];
    return { kind: amount === 0 ? "free" : "paid", amount, currency, period, perUnit };
  }
  if (CUSTOM.test(line)) return { kind: "custom", amount: null, currency: null, period: null, perUnit: null };
  if (FREE.test(line)) return { kind: "free", amount: 0, currency: null, period, perUnit };
  return { kind: "unknown", amount: null, currency: null, period: null, perUnit: null };
}

/** Comparable signature: two lines with the same signature state the same price. */
export function priceSignature(price: ParsedPrice): string {
  // Free is free and custom is custom however they are worded or denominated.
  if (price.kind === "free" || price.kind === "custom") return price.kind;
  return [price.kind, price.amount ?? "", price.currency ?? "", price.period ?? "", price.perUnit ?? ""].join("|");
}
