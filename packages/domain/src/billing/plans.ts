/** Limits enforced by the services (see usage/entitlements getLimit). */
export type EntitlementKey = "answer_engine.calls.monthly" | "prompts.active" | "competitors.per_brand";

/**
 * BIL-01 plans (USD, monthly). Each Paddle price carries its plan in `custom_data.agpPlan`, so prices
 * can be changed in Paddle without a deploy. The plan's limits apply unless an operator set an override
 * (Enterprise contracts) in `entitlements`, which the app can read but never write.
 */
export const PLANS = {
  free: {
    name: "Free",
    priceUsd: 0,
    tag: null,
    limits: { "answer_engine.calls.monthly": 300, "prompts.active": 25, "competitors.per_brand": 10 },
  },
  starter: {
    name: "Starter",
    priceUsd: 99,
    tag: "starter",
    limits: { "prompts.active": 100, "answer_engine.calls.monthly": 3000, "competitors.per_brand": 10 },
  },
  growth: {
    name: "Growth",
    priceUsd: 399,
    tag: "growth",
    limits: { "prompts.active": 500, "answer_engine.calls.monthly": 15000, "competitors.per_brand": 25 },
  },
} as const satisfies Record<
  string,
  { name: string; priceUsd: number; tag: string | null; limits: Record<EntitlementKey, number> }
>;

export type PlanId = keyof typeof PLANS;
export type PaidPlanId = Exclude<PlanId, "free">;
export const PAID_PLANS: PaidPlanId[] = ["starter", "growth"];

/** The paid plan a price's `custom_data.agpPlan` names, if any. */
export const planForTag = (tag: unknown): PaidPlanId | null => PAID_PLANS.find((p) => PLANS[p].tag === tag) ?? null;

/** Subscription statuses that keep the paid plan (past_due keeps it while Paddle retries the payment). */
export const PAID_STATUSES = new Set(["active", "trialing", "past_due"]);
