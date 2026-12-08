import type { Tx } from "@acknowleg/db";
import { z } from "zod";
import { PAID_STATUSES, planForTag, type PlanId } from "./plans";

/** The parts of a Paddle subscription billing uses. */
export const subscriptionSchema = z.object({
  id: z.string(),
  customer_id: z.string(),
  status: z.string(),
  custom_data: z.record(z.string(), z.unknown()).nullish(),
  current_billing_period: z.object({ ends_at: z.string() }).nullish(),
  scheduled_change: z.object({ action: z.string() }).nullish(),
  items: z.array(
    z.object({
      price: z.object({ id: z.string(), custom_data: z.record(z.string(), z.unknown()).nullish() }),
    }),
  ),
});
export type PaddleSubscription = z.infer<typeof subscriptionSchema>;

/** The plan a subscription pays for, from its price's `custom_data.agpPlan`. */
export const planOfSubscription = (sub: PaddleSubscription) => planForTag(sub.items[0]?.price.custom_data?.agpPlan);

/**
 * BIL-02: writes the subscription and the plan it pays for onto the billing account (getLimit then
 * applies that plan's limits). A canceled or paused subscription returns the organization to Free;
 * past_due keeps the plan while Paddle retries the payment. Enterprise accounts are left alone.
 */
export async function applySubscription(
  tx: Tx,
  organizationId: string,
  sub: PaddleSubscription | null,
): Promise<PlanId | "enterprise"> {
  const account = await tx.billingAccount.findFirstOrThrow({ where: { organizationId } });
  if (account.plan === "enterprise") return "enterprise";
  const paid = sub && PAID_STATUSES.has(sub.status) ? planOfSubscription(sub) : null;
  const plan: PlanId = paid ?? "free";
  const periodEnd = sub?.current_billing_period?.ends_at;
  await tx.billingAccount.update({
    where: { id: account.id },
    data: {
      plan,
      subscriptionId: sub?.id ?? null,
      status: sub?.status ?? null,
      currentPeriodEnd: periodEnd ? new Date(periodEnd) : null,
      cancelAtPeriodEnd: sub?.scheduled_change?.action === "cancel",
    },
  });
  return plan;
}
