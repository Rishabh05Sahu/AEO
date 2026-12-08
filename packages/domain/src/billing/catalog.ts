import { z } from "zod";
import type { CmsHttp } from "../content/cms/cms-http";
import { paddleRequest, type PaddleConfig } from "./paddle";
import { PAID_PLANS, PLANS, type PaidPlanId } from "./plans";

const priceList = z.array(
  z.object({
    id: z.string(),
    custom_data: z.record(z.string(), z.unknown()).nullish(),
    unit_price: z.object({ currency_code: z.string() }),
  }),
);

/** Active recurring prices (one page of up to 200 is plenty for a handful of plans). */
const activePrices = (http: CmsHttp, config: PaddleConfig) =>
  paddleRequest(http, config, "GET", "/prices?status=active&recurring=true&per_page=200", null, priceList);

/** The active USD price whose `custom_data.agpPlan` names the plan. */
export async function findPlanPrice(http: CmsHttp, config: PaddleConfig, plan: PaidPlanId) {
  const prices = await activePrices(http, config);
  return (
    prices.find((p) => p.custom_data?.agpPlan === PLANS[plan].tag && p.unit_price.currency_code === "USD")?.id ?? null
  );
}

/**
 * One-time setup: creates a SaaS product and a monthly USD price for each paid plan in the Paddle
 * account, tagged `custom_data.agpPlan`. Plans that already have a price are left alone.
 */
export async function ensurePaddlePrices(http: CmsHttp, config: PaddleConfig) {
  const results: { plan: string; priceId: string; created: boolean }[] = [];
  for (const id of PAID_PLANS) {
    const existing = await findPlanPrice(http, config, id);
    if (existing) {
      results.push({ plan: id, priceId: existing, created: false });
      continue;
    }
    const plan = PLANS[id];
    const product = await paddleRequest(
      http,
      config,
      "POST",
      "/products",
      { name: `Acknowleg ${plan.name}`, tax_category: "saas", custom_data: { agpPlan: plan.tag } },
      z.object({ id: z.string() }),
    );
    const price = await paddleRequest(
      http,
      config,
      "POST",
      "/prices",
      {
        product_id: product.id,
        description: `${plan.name} monthly (USD)`,
        name: `${plan.name} monthly`,
        unit_price: { amount: String(plan.priceUsd * 100), currency_code: "USD" },
        billing_cycle: { interval: "month", frequency: 1 },
        custom_data: { agpPlan: plan.tag },
      },
      z.object({ id: z.string() }),
    );
    results.push({ plan: id, priceId: price.id, created: true });
  }
  return results;
}
