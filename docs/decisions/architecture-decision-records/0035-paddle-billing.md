# ADR 0035 — Billing through Paddle (merchant of record) instead of Stripe

**Status:** Accepted · 2026-12-04 · supersedes the provider choice in [ADR 0034](0034-stripe-billing.md)

## Context
New Stripe accounts in India have been invite-only since May 2024, and since January 2026 they also need a live video KYC. The business is Indian and sells worldwide in USD.

A merchant of record sells to the customer itself: it calculates, collects and files sales tax and VAT in every country and pays the business out. That removes per-country tax registration from an early-stage team. Paddle is the most established merchant of record that onboards Indian sellers, and has a free sandbox. Dodo Payments is a younger alternative. Razorpay remains the candidate for INR customers later.

## Decision
- **Unchanged from ADR 0034:**
  - plans and prices (Free; Starter $99; Growth $399; Enterprise by contract);
  - the plan stored on `billing_accounts` and set only from verified provider data;
  - limits resolved at read in `getLimit` (operator override, then plan, then Free; the app still cannot write `entitlements`);
  - owner-only access;
  - events applied once.
- **Paddle Billing API v1** (`sandbox-api.paddle.com` for `pdl_sdbx_` keys, `api.paddle.com` for live), JSON with a Bearer API key, over the same SSRF-guarded, test-overridable transport.
- **Prices:** each Paddle price carries `custom_data.agpPlan` (`starter` or `growth`). `pnpm --filter @acknowleg/workers paddle:setup` creates the SaaS products and monthly USD prices once.
- **Checkout:**
  - The server creates a Paddle **transaction** with the price, the customer and `custom_data.organizationId` (set server-side, never by the browser).
  - The Billing page opens Paddle's overlay with Paddle.js (`Paddle.Checkout.open({ transactionId })`) using the public client-side token (`test_` or `live_`).
  - On `checkout.completed` the page reloads and syncs the subscription from Paddle. Paddle copies the transaction's custom data onto the subscription.
- **Default payment link:** Paddle requires one before it creates any transaction. In sandbox it is set to a placeholder (`https://localhost/billing/pay`) because the overlay does not use it. Live needs an https URL on an approved domain, set at deployment.
- **Customers are unique per email in Paddle,** so an owner of several organizations shares one customer. The uniqueness of `billing_accounts.customer_id` was dropped, and subscriptions are told apart by `custom_data.organizationId`. On 409 `customer_already_exists`, the existing id is reused.
- **Webhooks:**
  - `Paddle-Signature: ts=…;h1=…` is an HMAC-SHA256 of `ts:rawBody` with the destination secret, accepted within 5 minutes.
  - `subscription.*` events apply when the subscription's customer is that organization's billing customer.
  - `active`, `trialing` and `past_due` keep the plan; `paused` and `canceled` mean Free. A scheduled cancel is shown as "Ends …".
- **Portal:** `POST /customers/{id}/portal-sessions` → `urls.general.overview`.
- **Migrations:**
  - `billing_paddle` renames the tables (`customer_id`, `subscription_id`, `billing_events`) so RLS and grants carry over;
  - `billing_shared_customer` drops the customer uniqueness.

## Consequences
- **Integration-tested against a simulated Paddle:**
  - server-tagged transactions; events applied, duplicated, upgraded, past_due, scheduled-cancel and canceled;
  - sync on return; portal; a customer shared by two organizations;
  - a forged organization ignored; owner-only access;
  - Enterprise overrides; setup runs once.
- **Verified live in the Paddle sandbox:** price setup, overlay checkout with Paddle's own GST calculation for India, a test-card purchase synced on return (Starter active, limits applied), and the customer portal.
- **Webhooks need a public https URL,** so they arrive with deployment. Locally the plan syncs when the owner returns from checkout.
- **Before live payments,** Paddle reviews the business and website (pricing, terms, privacy and refund pages) and the live checkout domain must be approved.
- **Paddle's fee is higher than a plain gateway's,** about 5% plus 50¢ with tax handling included.
