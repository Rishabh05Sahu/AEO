import { conflict, validationFailed } from "@acknowleg/core";
import { withTenant } from "@acknowleg/db";
import { assertPermission, type TenantContext } from "@acknowleg/tenancy";
import { z } from "zod";
import { recordAudit } from "../audit";
import type { CmsHttp } from "../content/cms/cms-http";
import { getLimit } from "../usage/entitlements";
import { findPlanPrice } from "./catalog";
import { PaddleError, paddleConfig, paddleRequest } from "./paddle";
import { PAID_PLANS, PLANS, type PaidPlanId } from "./plans";
import { applySubscription, subscriptionSchema } from "./subscription";

const requirePaddle = () => {
  const config = paddleConfig();
  if (!config) throw validationFailed("Billing is not configured on this server (PADDLE_API_KEY)");
  return config;
};

const loadAccount = (organizationId: string) =>
  withTenant(organizationId, (tx) => tx.billingAccount.findFirst({ where: { organizationId } }));

/** BIL-03: the Billing page — current plan, subscription state, limits and the plans on offer. */
export async function getBilling(ctx: TenantContext) {
  assertPermission(ctx, "billing:manage");
  return withTenant(ctx.organizationId, async (tx) => {
    const account = await tx.billingAccount.findFirst({ where: { organizationId: ctx.organizationId } });
    const config = paddleConfig();
    return {
      configured: config !== null,
      checkout: config?.clientToken ? { clientToken: config.clientToken, sandbox: config.sandbox } : null,
      plan: account?.plan ?? "free",
      status: account?.status ?? null,
      currentPeriodEnd: account?.currentPeriodEnd ?? null,
      cancelAtPeriodEnd: account?.cancelAtPeriodEnd ?? false,
      hasSubscription: Boolean(account?.subscriptionId),
      limits: {
        "prompts.active": await getLimit(tx, ctx.organizationId, "prompts.active"),
        "answer_engine.calls.monthly": await getLimit(tx, ctx.organizationId, "answer_engine.calls.monthly"),
        "competitors.per_brand": await getLimit(tx, ctx.organizationId, "competitors.per_brand"),
      },
      plans: (["free", ...PAID_PLANS] as const).map((id) => ({
        id,
        name: PLANS[id].name,
        priceUsd: PLANS[id].priceUsd,
        limits: PLANS[id].limits,
      })),
    };
  });
}

/** The Paddle customer for the owner's email (one per email), creating it the first time. */
async function ensureCustomer(ctx: TenantContext, http: CmsHttp, email: string) {
  const config = requirePaddle();
  const existing = await loadAccount(ctx.organizationId);
  if (existing) return { config, account: existing };
  let customerId: string;
  try {
    customerId = (
      await paddleRequest(
        http,
        config,
        "POST",
        "/customers",
        { email, name: ctx.organizationName },
        z.object({ id: z.string() }),
      )
    ).id;
  } catch (error) {
    if (!(error instanceof PaddleError) || error.code !== "customer_already_exists") throw error;
    const found = /ctm_[a-z0-9]+/.exec(error.detail ?? "")?.[0];
    customerId =
      found ??
      (
        await paddleRequest(
          http,
          config,
          "GET",
          `/customers?email=${encodeURIComponent(email)}&status=active,archived`,
          null,
          z.array(z.object({ id: z.string() })),
        )
      )[0]!.id;
  }
  const account = await withTenant(ctx.organizationId, (tx) =>
    tx.billingAccount.create({ data: { organizationId: ctx.organizationId, customerId } }),
  );
  return { config, account };
}

/**
 * BIL-04: creates the Paddle transaction for a paid plan, with the organization in `custom_data`
 * set here on the server (never by the browser). The Billing page opens Paddle's checkout overlay
 * for it; card or other payment details are entered on Paddle's checkout only.
 */
export async function startCheckout(ctx: TenantContext, http: CmsHttp, input: { plan: string; email: string }) {
  assertPermission(ctx, "billing:manage");
  if (!PAID_PLANS.includes(input.plan as PaidPlanId)) throw validationFailed("Choose Starter or Growth");
  const { config, account } = await ensureCustomer(ctx, http, input.email);
  if (account.plan === "enterprise")
    throw conflict("This organization is on an Enterprise contract; contact us to change it");
  if (account.subscriptionId && account.status && account.status !== "canceled") {
    throw conflict("There is already a subscription; change plans from Manage billing");
  }
  const price = await findPlanPrice(http, config, input.plan as PaidPlanId);
  if (!price)
    throw validationFailed(
      `Paddle has no active price for ${PLANS[input.plan as PaidPlanId].name}; run the billing setup first`,
    );
  const transaction = await paddleRequest(
    http,
    config,
    "POST",
    "/transactions",
    {
      items: [{ price_id: price, quantity: 1 }],
      customer_id: account.customerId,
      custom_data: { organizationId: ctx.organizationId },
    },
    z.object({ id: z.string() }),
  );
  await withTenant(ctx.organizationId, (tx) =>
    recordAudit(tx, ctx, {
      action: "billing.checkout_started",
      targetType: "billing_account",
      targetId: account.id,
      metadata: { plan: input.plan },
    }),
  );
  return { transactionId: transaction.id };
}

/** BIL-05: Paddle's customer portal (payment method, invoices, cancel). */
export async function openBillingPortal(ctx: TenantContext, http: CmsHttp) {
  assertPermission(ctx, "billing:manage");
  const config = requirePaddle();
  const account = await loadAccount(ctx.organizationId);
  if (!account) throw conflict("No billing account yet; choose a plan first");
  const session = await paddleRequest(
    http,
    config,
    "POST",
    `/customers/${encodeURIComponent(account.customerId)}/portal-sessions`,
    account.subscriptionId ? { subscription_ids: [account.subscriptionId] } : {},
    z.object({ urls: z.object({ general: z.object({ overview: z.string() }) }) }),
  );
  return { url: session.urls.general.overview };
}

/**
 * Reads this organization's subscription from Paddle and applies it (on return from checkout or the
 * portal), so the page is right without waiting for — or having — the webhook. A customer shared
 * by several organizations is told apart by the subscription's `custom_data.organizationId`.
 */
export async function syncBilling(ctx: TenantContext, http: CmsHttp) {
  assertPermission(ctx, "billing:manage");
  const config = requirePaddle();
  const account = await loadAccount(ctx.organizationId);
  if (!account) return { plan: "free" };
  const subs = await paddleRequest(
    http,
    config,
    "GET",
    `/subscriptions?customer_id=${encodeURIComponent(account.customerId)}&per_page=50`,
    null,
    z.array(subscriptionSchema),
  );
  const mine = subs.filter((s) => s.custom_data?.organizationId === ctx.organizationId);
  const current = mine.find((s) => s.status !== "canceled") ?? null;
  const plan = await withTenant(ctx.organizationId, (tx) => applySubscription(tx, ctx.organizationId, current));
  return { plan };
}
