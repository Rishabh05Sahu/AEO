/**
 * C2.5: products the website assistant suggests for a visitor's question, chosen by code (pure)
 * so every suggestion is explainable: words of the question found in the product's title (worth
 * 3) or description (worth 1). Draft, archived and unpublished products are never suggested.
 */
export interface CatalogItem {
  id: string;
  title: string;
  description: string;
  url: string | null;
  status: string;
  priceMin: string | null;
  priceMax: string | null;
  currency: string | null;
  cartVariantId: string | null;
  available: boolean;
}

export interface SuggestedProduct {
  id: string;
  title: string;
  url: string;
  price: string | null;
  /** Shopify cart permalink adding one of the first variant; null when it cannot be bought. */
  cartUrl: string | null;
}

export const MAX_SUGGESTED = 3;
const MIN_SCORE = 3;
const STOP = new Set(
  "a an and are best buy can do does for from get good have how i in is it me my need of on or show some that the this to want what which with you your".split(
    " ",
  ),
);
const NO_SPACE = /[\p{sc=Han}\p{sc=Hiragana}\p{sc=Katakana}\p{sc=Thai}]/u;

function words(text: string): string[] {
  return (text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).filter((w) => w.length >= 2 && !STOP.has(w));
}

/** "shoe" matches "shoes" and the reverse; other words must be equal. */
const same = (a: string, b: string) => a === b || (a.length > 3 && (a === `${b}s` || b === `${a}s`));

function score(question: string[], rawQuestion: string, item: CatalogItem): number {
  const title = words(item.title);
  const description = new Set(words(item.description.slice(0, 1000)));
  let total = 0;
  for (const w of question) {
    if (title.some((t) => same(t, w))) total += 3;
    else if ([...description].some((d) => same(d, w))) total += 1;
  }
  // Scripts without spaces: a product title written inside the question counts in full.
  if (NO_SPACE.test(item.title) && rawQuestion.includes(item.title.trim())) total += MIN_SCORE;
  return total;
}

function price(item: CatalogItem): string | null {
  if (!item.priceMin || !item.currency) return null;
  return item.priceMax && item.priceMax !== item.priceMin
    ? `${item.currency} ${item.priceMin}–${item.priceMax}`
    : `${item.currency} ${item.priceMin}`;
}

export function cartUrl(item: Pick<CatalogItem, "url" | "cartVariantId" | "available">): string | null {
  if (!item.url || !item.cartVariantId || !item.available || !/^\d+$/.test(item.cartVariantId)) return null;
  const page = URL.parse(item.url);
  return page?.protocol === "https:" ? `${page.origin}/cart/${item.cartVariantId}:1` : null;
}

export function suggestProducts(question: string, catalog: CatalogItem[]): SuggestedProduct[] {
  const q = [...new Set(words(question))];
  return catalog
    .filter((item) => item.status === "active" && item.url?.startsWith("https://"))
    .map((item) => ({ item, score: score(q, question, item) }))
    .filter((s) => s.score >= MIN_SCORE)
    .sort(
      (a, b) =>
        b.score - a.score ||
        Number(b.item.available) - Number(a.item.available) ||
        a.item.title.localeCompare(b.item.title),
    )
    .slice(0, MAX_SUGGESTED)
    .map(({ item }) => ({
      id: item.id,
      title: item.title,
      url: item.url!,
      price: price(item),
      cartUrl: cartUrl(item),
    }));
}
