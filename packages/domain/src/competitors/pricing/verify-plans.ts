import type { CitedPlan } from "@acknowleg/answer-engines";
import { parsePrice, type ParsedPrice } from "./parse-price";

const MAX_PLANS = 30;
const MAX_NAME = 80;

export interface VerifiedPlan {
  name: string;
  /** The page line the price was read from, verbatim; null when the page states none. */
  priceText: string | null;
  price: ParsedPrice;
  /** 1-based lines cited as evidence: the name line, then the price line if any. */
  evidenceLines: number[];
}

const squash = (text: string) => text.replace(/\s+/g, " ").trim();

/** "Growth Plan" and "Growth" are the same plan (pricing pages repeat plans in comparison tables). */
export const planKey = (name: string) =>
  squash(name)
    .toLowerCase()
    .replace(/\s+(?:plan|tier|package)$/, "");

function readPrice(plan: CitedPlan, line: (n: number) => string | null) {
  for (const n of plan.priceLines) {
    const text = line(n);
    if (!text) continue;
    const price = parsePrice(text);
    if (price.kind !== "unknown") return { n, text, price };
  }
  return null;
}

/**
 * Keeps plans whose name appears in the cited name line; reads each price from the first cited
 * price line that states one. Unknown line numbers and names not on the page are dropped, so every
 * stored plan and price can be pointed at on the page. A plan cited twice (e.g. "Growth" and
 * "Growth Plan") is kept once, preferring the citation that states a price.
 */
export function verifyPlans(lines: string[], cited: CitedPlan[]): { plans: VerifiedPlan[]; dropped: number } {
  const byKey = new Map<string, VerifiedPlan>();
  let dropped = 0;
  const line = (n: number) => (Number.isInteger(n) && n >= 1 && n <= lines.length ? lines[n - 1]! : null);

  for (const plan of cited) {
    const name = squash(plan.name);
    const nameLine = line(plan.nameLine);
    const key = planKey(name);
    const existing = byKey.get(key);
    if (!name || name.length > MAX_NAME || !nameLine || !squash(nameLine).toLowerCase().includes(name.toLowerCase())) {
      dropped += 1;
      continue;
    }
    const chosen = readPrice(plan, line);
    if (existing && (existing.priceText !== null || !chosen)) {
      dropped += 1;
      continue;
    }
    if (!existing && byKey.size >= MAX_PLANS) {
      dropped += 1;
      continue;
    }
    if (existing) dropped += 1;
    byKey.set(key, {
      name: existing?.name ?? name,
      priceText: chosen?.text ?? null,
      price: chosen?.price ?? parsePrice(""),
      evidenceLines: chosen ? [plan.nameLine, chosen.n] : [plan.nameLine],
    });
  }
  return { plans: [...byKey.values()], dropped };
}
