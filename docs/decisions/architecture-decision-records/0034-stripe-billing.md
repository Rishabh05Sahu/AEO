# ADR 0034 — Stripe billing: hosted Checkout and portal, plan on the billing account, limits resolved at read

**Status:** Superseded in part by [ADR 0035](0035-paddle-billing.md) (provider: Paddle; Stripe is invite-only in India) · 2026-12-04

## Context
Phase 14 includes billing. Plans (chosen 2026-12-04, USD monthly):
- **Free:** 25 active prompts, 300 AI calls a month, 10 competitors per brand.
- **Starter, $99:** 100 prompts, 3,000 calls.
- **Growth, $399:** 500 prompts, 15,000 calls, 25 competitors.
- **Enterprise:** by contract.

An earlier rule (visibility migration) makes `entitlements` read-only for the app: "entitlements are set by operators, never by the app".

## Decision
- **Card data never touches the platform.** Paying is Stripe Checkout (hosted), and changing plan or card, invoices and cancelling are the Stripe customer portal. Only owners (`billing:manage`) see Billing.
- **Plans live in code and are found in Stripe by price `lookup_key`.** Prices can change in Stripe without a deploy. `pnpm --filter @acknowleg/workers stripe:setup` creates the products and prices once and is safe to rerun.
- **What the app stores:** `billing_accounts` holds the customer, subscription, status, period end and **plan**. The plan is set only from Stripe data:
  - verified webhooks: `customer.subscription.created`, `customer.subscription.updated` and `customer.subscription.deleted`, with signatures checked over the raw body within 5 minutes;
  - or a sync that reads the customer's subscriptions on return from Stripe, so it works locally without the Stripe CLI.

  `active`, `trialing` and `past_due` keep the plan; anything else is Free.
- **Limits are resolved at read time** in `getLimit`: an operator override in `entitlements` first (Enterprise; the app still cannot write that table), then the plan's limits, then Free. The earlier rule stands. A first version wrote entitlements from billing; the database refused it, and the design was changed instead of granting the write.
- **Tenant safety:** the subscription's `metadata.organizationId` (set at checkout) names the organization, and the event's customer must equal that organization's billing account customer. Event ids are recorded once per organization, because Stripe retries.
- **No Stripe SDK:** a small form-encoded REST client over the same SSRF-guarded, test-overridable transport as other integrations. It handles subscriptions with `current_period_end` on the item (API 2025-03-31 and later) or at the top level.

## Consequences
- **Integration-tested against a simulated Stripe:**
  - checkout parameters; webhook apply, duplicate, upgrade, past_due, cancel back to Free;
  - sync on return; portal;
  - a forged organization in metadata ignored; owner-only access;
  - Enterprise overrides win and the app cannot write entitlements;
  - price setup runs once.
- **Not verified against a real Stripe test account yet** (waiting for the account).
- **Downgrades:** existing active prompts above a new lower limit stay active; the limit stops new ones and further monitoring calls.
- **Not built:**
  - tax (Stripe Tax);
  - trials;
  - INR prices;
  - metered overage;
  - dunning emails beyond Stripe's own.
