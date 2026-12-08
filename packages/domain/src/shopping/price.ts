/**
 * Prices an answer states next to a product, compared with the catalog's own price range.
 * "$" means the catalog currency when that is a dollar currency, otherwise USD.
 */
const SYMBOLS: Record<string, string> = { "€": "EUR", "£": "GBP", "₹": "INR", "¥": "JPY" };
const DOLLARS = new Set(["USD", "CAD", "AUD", "NZD", "SGD", "HKD", "MXN"]);
const AMOUNT =
  /(?:([$€£₹¥])\s?|\b(USD|EUR|GBP|INR|CAD|AUD|JPY|NZD|SGD|HKD)\s?)(\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)(?!\d)/gi;

export interface StatedPrice {
  amount: string;
  currency: string;
}

export function pricesIn(text: string, catalogCurrency: string | null): StatedPrice[] {
  const out: StatedPrice[] = [];
  for (const m of text.matchAll(AMOUNT)) {
    const symbol = m[1];
    const currency = symbol
      ? symbol === "$"
        ? catalogCurrency && DOLLARS.has(catalogCurrency)
          ? catalogCurrency
          : "USD"
        : SYMBOLS[symbol]!
      : m[2]!.toUpperCase();
    out.push({ amount: m[3]!.replace(/,/g, ""), currency });
  }
  return out;
}

export type PriceStatus = "match" | "mismatch" | "not_stated" | "unverifiable";

/**
 * match: some stated price in the product's currency lies within its variant price range (1% or
 * 0.50 tolerance); mismatch: prices in that currency are stated but none fits; unverifiable: no
 * catalog price, or only other currencies stated.
 */
export function judgePrice(
  stated: StatedPrice[],
  catalog: { priceMin: number | null; priceMax: number | null; currency: string | null },
): { status: PriceStatus; price: StatedPrice | null } {
  if (stated.length === 0) return { status: "not_stated", price: null };
  if (catalog.priceMin === null || catalog.priceMax === null || !catalog.currency) {
    return { status: "unverifiable", price: stated[0]! };
  }
  const same = stated.filter((p) => p.currency === catalog.currency);
  if (same.length === 0) return { status: "unverifiable", price: stated[0]! };
  const slack = (v: number) => Math.max(v * 0.01, 0.5);
  const fits = same.find((p) => {
    const v = Number(p.amount);
    return v >= catalog.priceMin! - slack(catalog.priceMin!) && v <= catalog.priceMax! + slack(catalog.priceMax!);
  });
  return fits ? { status: "match", price: fits } : { status: "mismatch", price: same[0]! };
}
