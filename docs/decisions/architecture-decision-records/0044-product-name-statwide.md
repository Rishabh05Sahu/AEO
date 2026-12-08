# ADR 0044 — Product renamed Statwide

**Status:** Accepted · 2026-12-08 · Supersedes [ADR 0037](0037-product-name-acknowleg.md)

## Context
Four days after naming the product Acknowleg (ADR 0037), the owner renamed it **Statwide**. Nothing has launched yet: there are no production users, no issued customer API keys and no production database. A full rename costs little now and more later.

## Decision
- **The user-visible name is "Statwide".** This covers everything that ADR 0037 named Acknowleg: the browser title, auth pages, emails (`APP_NAME`), marketing and legal pages, the OpenAPI title, the MCP server info and realm (`statwide`), Paddle product names, the Meta Conversions API `lead_event_source`, and the Meta audience name.
- **The workspace package scope is `@statwide/*`.**
- **Crawler identity is `StatwideBot`** (robots.txt token and user agent).
- **The organization export format is `statwide-organization-export`.** No exports have been issued outside tests.
- **The deploy SSH key default is `~/.ssh/statwide_deploy`.**
- **Unchanged:**
  - the `agp_` identifiers that ADR 0037 kept, for the same reasons: database roles, `agp_live_` keys, the `agp_aid` cookie and tracker attributes;
  - the encryption of stored credentials, which never used the product name.
- **History is not rewritten.** `CHANGELOG.md` entries before this rename and ADR 0037 keep the old name.
- **The app runs at `aeo.statwide.com`** (DNS on Cloudflare, `A aeo → 15.252.26.28`, DNS only; HTTPS from Let's Encrypt via Caddy). Mail is sent from `no-reply@statwide.com` and support is `support@statwide.com`. `statwide.ai` (a friend's GoDaddy account) and `acknowleg.com` are not used by the product.

## Consequences
- Meta records were renamed on 2026-12-08: the app, the business portfolio, the pixel ("Statwide website"), and the Facebook Page name and bio (Page name pending Meta review).
- External records that still carry the old name until renamed in each provider:
  - HubSpot: the app (needs a project upload);
  - Paddle: the sandbox products (`paddle:setup` or the dashboard);
  - Shopify: the Dev Dashboard app.
- Verified by the gates on 2026-12-08:
  - install, typecheck and lint (0 errors), and prettier;
  - unit: 365 passed;
  - integration: 234/234 on local Docker;
  - e2e: 26 passed, 3 skipped (live Gemini ×2, WordPress publish), with fixture workers.
- The only code fix needed was a test: `meta.test.ts` now clears `META_LOGIN_CONFIG_ID`, because a developer `.env` with a login configuration changed the install URL it asserts on.
