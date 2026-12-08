import type { Tx } from "@acknowleg/db";
import { PLANS, type EntitlementKey, type PlanId } from "../billing/plans";

export type { EntitlementKey } from "../billing/plans";

/** Limits without a plan (the Free plan's limits). */
export const ENTITLEMENT_DEFAULTS = PLANS.free.limits;

/**
 * An organization's limit, in order: an operator-set override in `entitlements` (the app can only
 * read that table; Enterprise contracts live there), then the billing plan's limit (the plan comes
 * only from verified Stripe data), then the Free defaults.
 */
export async function getLimit(tx: Tx, organizationId: string, key: EntitlementKey): Promise<number> {
  const override = await tx.entitlement.findUnique({
    where: { organizationId_key: { organizationId, key } },
    select: { limitValue: true },
  });
  if (override) return override.limitValue;
  const account = await tx.billingAccount.findFirst({ where: { organizationId }, select: { plan: true } });
  const plan = account && account.plan in PLANS ? PLANS[account.plan as PlanId] : PLANS.free;
  return plan.limits[key];
}

export function startOfMonthUtc(now = new Date()): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
}
