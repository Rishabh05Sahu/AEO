import { priceSignature, type ParsedPrice } from "./parse-price";
import { planKey } from "./verify-plans";

export interface PlanPrice {
  name: string;
  priceText: string | null;
  price: ParsedPrice;
}

export type PricingChangeKind = "plan_added" | "plan_removed" | "price_changed";

export interface PricingDiffEntry {
  kind: PricingChangeKind;
  planName: string;
  beforeText: string | null;
  afterText: string | null;
}

/**
 * Plan-level differences between two extractions, matched by plan name (case-insensitive).
 * A price counts as changed only when what it states changed (amount, currency, period, basis),
 * not when its wording did.
 */
export function diffPricing(before: PlanPrice[], after: PlanPrice[]): PricingDiffEntry[] {
  const byName = (plans: PlanPrice[]) => new Map(plans.map((p) => [planKey(p.name), p]));
  const old = byName(before);
  const now = byName(after);
  const entries: PricingDiffEntry[] = [];
  for (const plan of after) {
    const previous = old.get(planKey(plan.name));
    if (!previous) {
      entries.push({ kind: "plan_added", planName: plan.name, beforeText: null, afterText: plan.priceText });
    } else if (priceSignature(previous.price) !== priceSignature(plan.price)) {
      entries.push({
        kind: "price_changed",
        planName: plan.name,
        beforeText: previous.priceText,
        afterText: plan.priceText,
      });
    }
  }
  for (const plan of before) {
    if (!now.has(planKey(plan.name))) {
      entries.push({ kind: "plan_removed", planName: plan.name, beforeText: plan.priceText, afterText: null });
    }
  }
  return entries;
}

/** One-line description for alerts and the change list. */
export function describePricingChange(entry: PricingDiffEntry): string {
  switch (entry.kind) {
    case "plan_added":
      return `New plan "${entry.planName}"${entry.afterText ? `: ${entry.afterText}` : ""}`;
    case "plan_removed":
      return `Plan "${entry.planName}" removed`;
    case "price_changed":
      return `"${entry.planName}" price changed from "${entry.beforeText ?? "none"}" to "${entry.afterText ?? "none"}"`;
  }
}
