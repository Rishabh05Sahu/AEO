# ADR 0029 — Shopify: one public app with OAuth, blog-article publishing and catalog sync

**Status:** Accepted · 2026-12-02

## Context
Many customers are e-commerce brands on Shopify. Since 1 January 2026 merchants cannot create new legacy custom apps with a copy-paste Admin API token. A single app installed on many unrelated stores must be a **public** app: unlisted is allowed, but it is still reviewed. Using one custom app per merchant is not allowed.

## Decision
- **One public (unlisted) Shopify app per deployment.** Its client ID and secret come from the Dev Dashboard (`SHOPIFY_CLIENT_ID`, `SHOPIFY_CLIENT_SECRET`). Scopes: `write_content` for blog articles and `read_products` for the catalog.
- **Install** is OAuth (authorization code grant), and returns an **expiring** offline token (`expiring=1`, form-encoded):
  1. **Start:** "Connect Shopify store" (`integration:manage`) normalizes the shop to `*.myshopify.com` only. It stores a nonce plus the organization, brand, member and shop in an HMAC-signed, httpOnly, path-scoped cookie (10 minutes), and redirects to Shopify.
  2. **Callback checks:** Shopify's query HMAC (constant-time), the nonce, the shop, the same member, and the cookie age. Only then is the code exchanged.
  3. **Save:** the token bundle (1-hour access token, 90-day refresh token, expiry times, scopes) is encrypted per organization (AES-256-GCM, as for WordPress). The shop name, primary domain and target blog are saved, and the audit log records only a token fingerprint.
  4. **Refresh:** every Shopify call goes through `shopifyClientFor`. Within 5 minutes of expiry it refreshes under a row lock on the connection (`SELECT … FOR UPDATE`), because Shopify rotates the refresh token on every use and two refreshes at once could break the chain. A refresh token Shopify rejects clears the stored pair and marks the connection "reconnect". Amended 2026-12-04: Shopify no longer accepts non-expiring tokens (HTTP 403), which the first real-store test exposed.
- **Publishing** goes through a common `Publisher` interface (WordPress and Shopify) under the same idempotency rules:
  - update the known post; recreate it if it was deleted on the CMS;
  - after a crash, find the article by title modified since the attempt started;
  - modes: draft (hidden), publish, schedule (`publishDate`).
  - Remote ids are stored as text (`remote_ref`).
- **Catalog sync** (job): products 100 per page by cursor, up to 5,000, with price range, status, URL and description. Products that are gone are removed, which prepares Phase 13.
- **Webhooks** (HMAC on the raw body):
  - `app/uninstalled` deletes the token;
  - `shop/redact` erases the shop's catalog;
  - customer topics need nothing, because no customer data is stored.

  They run in a dedicated `app.shopify_shop` database context whose RLS policies expose only that shop's connections and their products. The catalog policy rejects writes and applies only in that context, because Postgres combines policies with OR and an always-on clause would let a tenant write rows labelled with another organization. This was caught while writing the migration.
- **Admin API version:** `2026-07`, pinned.

## Consequences
- **Integration-tested** against a simulated shop (OAuth token endpoint plus Admin GraphQL):
  - install, with forged, replayed and mismatched callbacks and non-admins rejected;
  - draft, publish (same article), recreate after deletion;
  - a 150-product catalog in 2 pages, then removals;
  - uninstall and redact for one shop, while another organization's shop is untouched.
- **Verified against a real development store (2026-12-04):**
  - OAuth install through Shopify's approval screen;
  - 17 of 17 products synced;
  - an article created as a hidden draft in the store's blog.

  Not yet observed live: a refresh after the first hour (integration-tested), and webhooks. Shopify sends webhooks only to HTTPS addresses, so they wait for the deployment. Real merchants need the app to pass Shopify review, which requires a public HTTPS deployment (Phase 15).
- **Not built:**
  - choosing among several blogs (the first blog is used);
  - publishing as Online Store pages;
  - product-level SEO.
- The web app now bundles the guarded fetcher for the OAuth exchange. Its stream typing was widened so it compiles with the DOM and Node type libraries alike.
