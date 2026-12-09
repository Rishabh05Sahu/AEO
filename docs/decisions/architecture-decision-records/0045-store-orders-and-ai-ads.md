# ADR 0045 — Store orders attributed to AI assistants; AI ads kept apart from organic AI

**Status:** Accepted · 2026-12-09

## Context
For e-commerce clients (e.g. a fashion store), the conversion that matters is an **order**, not a form. Results (ADR 0040) counted visits, leads and ad spend only.

Ads now appear inside AI assistants (e.g. ChatGPT ads). The channel rules (v1) classified any visit from an assistant as organic AI. An ad click tagged `utm_medium=cpc` was therefore counted as an organic ChatGPT visit, and the paid signal was lost.

No AI provider shares who clicked. Attribution has to come from the client's own site or store.

## Decision
- **Channel rules v2 (`channels-v2`):** an AI visit that also carries a paid signal becomes `<engine> Ads`, e.g. `ChatGPT Ads`, `Perplexity Ads`.
  - A paid signal is an ad click id (`gclid`, `fbclid`, …) or a paid `utm_medium` (`cpc`, `paid*`, …).
  - The channel stays `ai`, so AI attribution still includes it, but Results shows it as its own row.
  - Sessions keep the rules version that classified them.
- **Store orders (ORD-01), from Shopify's own customer journey** (`Order.customerJourneySummary`, first and last visit). Our tracking script is not needed for this.
  - Each order is classified with the same channel rules; the last visit is credited, and the first visit is stored too.
  - Table `store_orders`, with RLS by organization.
  - **No customer data is stored**: only the order id and number, date, total (exact micros in the shop currency), cancelled flag, source fields and rules version. Test orders are skipped. Cancelled orders are stored but excluded from counts and revenue.
- **Scope `read_orders` is requested but optional.** Stores that do not grant it still connect; the order sync fails with "reconnect to allow reading orders". Without `read_all_orders`, Shopify exposes 60 days, so every sync re-reads the last 60 days and upserts.
- **Sync** on demand (Results › Sync orders now, `revenue:manage`) and daily at 04:00 UTC through a system dispatcher. A scheduler read-only policy on `cms_connections` lists connected stores.
- **Results v2:** orders, revenue by currency and cost per order per source. Totals include orders, AI orders, revenue and AI revenue. Currencies are never added together.

- **Conversion screen (CNV-01):** Revenue › Conversion joins per-engine visibility (answers we collected) with per-assistant results (visits, leads, orders, revenue).
  - Engines map to assistants: openai → ChatGPT, gemini → Gemini.
  - The two halves are measured differently, so they are shown side by side, never multiplied into a modelled figure.
  - It needs `visibility:read` and `revenue:read`, so members and above can see it; viewers cannot.
- **Meeting booking (CNV-02):** an optional https booking URL per tracking site.
  - It is returned with an assistant reply only when the assistant offers a hand-off.
  - The widget sets it as an attribute, never as HTML, and opens it with `noopener`.
  - Each click is recorded as the conversion `meeting_booking`.

## Consequences
- Existing Shopify connections must be reconnected to grant `read_orders`. The Shopify app version must declare `read_orders`, and Shopify requires the protected-customer-data access request for order data.
- Orders whose journey Shopify did not record (POS, drafts, some apps) show as "Not tracked".
- Shopify's journey reflects Shopify's own session tracking; it can differ slightly from our script's sessions. Both use the same channel rules.
- ChatGPT Ads spend has no official API; cost per order for it needs a report import (planned).

## Addendum (2026-12-09): WooCommerce orders (ORD-02)
- A WordPress connection becomes a store when an admin turns on WooCommerce orders (`config.orders = "woocommerce"`). The same application password calls `wc/v3/orders` (WooCommerce accepts WordPress application passwords); the user must be an Administrator or Shop manager.
- The source is WooCommerce's own order attribution (WooCommerce 8.5+, on by default): `_wc_order_attribution_session_entry`, `_referrer` and `_utm_*` order meta, classified with channel rules v2 as the last visit. Admin-created or unattributed orders are "Not tracked". There is no first-visit data.
- Counted statuses: processing, completed, on-hold. Cancelled and refunded are stored but excluded. Pending, failed and drafts are skipped. External ids are `woo:<id>` in `store_orders`, so no new table.

