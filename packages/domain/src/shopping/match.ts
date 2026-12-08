import { judgePrice, pricesIn, type PriceStatus, type StatedPrice } from "./price";

/**
 * Rules products-v1: finds catalog products in an AI answer.
 * - By title: the whole product title (case, accents and punctuation ignored; a leading "The"
 *   optional) appears as a phrase. Titles of three or more words match on their own; two-word
 *   titles ("Gift Card") only when the answer also names the brand; one-word or very short
 *   titles only by URL.
 * - By URL: the answer cites or contains the product's own page (same host, /products/<handle>).
 * The price is read from the sentence that names the product.
 */
export const PRODUCT_RULES_VERSION = "products-v2";

/**
 * products-v2 adds context, learned from live Gemini answers that only echoed the question
 * ("I cannot confirm if the Collection Snowboard: Hydrogen is available"):
 * - prompted: the prompt itself names the product, so the answer may just repeat it;
 * - unrecognized: the sentence says the assistant cannot find, confirm or does not know it.
 * Only mentions that are neither count as the product appearing in an answer.
 */
const NOT_RECOGNIZED =
  /\b(?:can(?:not|'t|’t)|could(?:n't|n’t| not)|unable to|not able to|do(?:es)?(?: not|n't|n’t) have|no (?:information|details|record|results|data)|not (?:aware of|familiar with|sure (?:if|whether))|unfamiliar with|isn(?:'t|’t) (?:listed|available)|not (?:currently )?(?:listed|available|found))\b/i;

export interface MatchableProduct {
  id: string;
  title: string;
  handle: string;
  url: string | null;
  priceMin: number | null;
  priceMax: number | null;
  currency: string | null;
}

export interface ProductMatch {
  productId: string;
  prompted: boolean;
  unrecognized: boolean;
  method: "title" | "url" | "title_and_url";
  matchedText: string;
  position: number;
  cited: boolean;
  priceStatus: PriceStatus;
  statedPrice: StatedPrice | null;
  excerpt: string | null;
}

export const normalize = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

function titleKey(title: string, brandNamed: boolean): string | null {
  const key = normalize(title).replace(/^the /, "");
  const words = key.split(" ").length;
  if (key.length < 8 || words < 2) return null;
  return words >= 3 || brandNamed ? key : null;
}

/** Sentences with their original text, so the excerpt and prices come from what the answer said. */
function sentences(text: string): string[] {
  return text
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function pageOf(url: string): { host: string; path: string } | null {
  try {
    const u = new URL(url);
    return { host: u.hostname.replace(/^www\./, "").toLowerCase(), path: u.pathname.replace(/\/$/, "").toLowerCase() };
  } catch {
    return null;
  }
}

function citesProduct(product: MatchableProduct, urls: string[]): string | null {
  const own = product.url ? pageOf(product.url) : null;
  if (!own) return null;
  const path = `/products/${product.handle.toLowerCase()}`;
  return (
    urls.find((u) => {
      const p = pageOf(u);
      return p !== null && p.host === own.host && (p.path === path || p.path.endsWith(path));
    }) ?? null
  );
}

export function matchProducts(
  answerText: string,
  citationUrls: string[],
  products: MatchableProduct[],
  brandNames: string[] = [],
  promptText = "",
): ProductMatch[] {
  const prompt = ` ${normalize(promptText)} `;
  const parts = sentences(answerText).map((original) => ({ original, normalized: ` ${normalize(original)} ` }));
  const whole = ` ${normalize(answerText)} `;
  const brandNamed = brandNames.some((n) => normalize(n).length >= 2 && whole.includes(` ${normalize(n)} `));
  const linkedInText = [...answerText.matchAll(/https?:\/\/[^\s)<>\]"']+/g)].map((m) => m[0]);
  const found: (Omit<ProductMatch, "position"> & { order: number })[] = [];

  for (const product of products) {
    const key = titleKey(product.title, brandNamed);
    let sentenceIndex = -1;
    let offset = 0;
    if (key) {
      sentenceIndex = parts.findIndex((p) => p.normalized.includes(` ${key} `));
      if (sentenceIndex >= 0) offset = parts[sentenceIndex]!.normalized.indexOf(` ${key} `);
    }
    const citedUrl = citesProduct(product, [...citationUrls, ...linkedInText]);
    if (sentenceIndex < 0 && !citedUrl) continue;
    const sentence = sentenceIndex >= 0 ? parts[sentenceIndex]!.original : null;
    const price = sentence
      ? judgePrice(pricesIn(sentence, product.currency), product)
      : { status: "not_stated" as const, price: null };
    const prompted = key !== null && prompt.includes(` ${key} `);
    // Asked by name, answered without a link or price, and the answer says it cannot find or confirm
    // anything: the disclaimer may sit in another sentence ("I do not have access… check whether X is
    // available"), so the whole answer is checked in that case.
    const disclaimed = NOT_RECOGNIZED.test(answerText) && price.status === "not_stated";
    found.push({
      productId: product.id,
      prompted,
      unrecognized:
        citedUrl === null && sentence !== null && (NOT_RECOGNIZED.test(sentence) || (prompted && disclaimed)),
      method: sentenceIndex >= 0 && citedUrl ? "title_and_url" : sentenceIndex >= 0 ? "title" : "url",
      matchedText: sentenceIndex >= 0 ? product.title.slice(0, 300) : citedUrl!.slice(0, 300),
      cited: citedUrl !== null,
      priceStatus: price.status,
      statedPrice: price.price,
      excerpt: sentence ? sentence.slice(0, 500) : null,
      order: sentenceIndex >= 0 ? sentenceIndex * 100_000 + offset : Number.MAX_SAFE_INTEGER,
    });
  }
  return found.sort((a, b) => a.order - b.order).map(({ order: _order, ...m }, i) => ({ ...m, position: i + 1 }));
}
