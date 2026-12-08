# ADR 0037 — Product named Acknowleg; internal `agp_` identifiers kept

**Status:** Superseded by [ADR 0044](0044-product-name-statwide.md) (renamed Statwide, 2026-12-08) · 2026-12-04

## Context
The product was built under the working name "AI Growth Platform" with the package scope `@agp`. On 2026-12-04 the owner chose the product name **Acknowleg** and registered **acknowleg.com** (GoDaddy, expires 2027-12-04).

The `agp` prefix also appears in identifiers that live outside the source tree or in customer data. Renaming those has a cost that renaming source code does not.

## Decision
- **The user-visible name is "Acknowleg".** That covers the browser title, the auth pages, emails (`APP_NAME`), the OpenAPI title, the MCP server info (`acknowleg`) and its `WWW-Authenticate` realm, the Paddle product names, the HubSpot app description, the README and the product docs.
- **The workspace package scope is `@acknowleg/*`**, replacing `@agp/*`. This covers package names, imports, filters, the Dockerfile, CI and the lockfile.
- **These identifiers are kept on purpose:**
  - **Database roles** `agp_app`, `agp_owner`, `agp_crm_sync_app` and the local database names. They already exist on Neon and in the migrations; renaming them needs coordinated role migrations and changes to every connection string, for no user benefit.
  - **API key prefix `agp_live_`.** Issued keys would stop working. If a public prefix change is wanted later, issue `ack_live_` for new keys and keep accepting `agp_live_`.
  - **Tracking cookie `agp_aid`.** Renaming it would split returning visitors into new ones and break attribution lookback.
  - **External app records** created under the old name in provider dashboards: the Shopify Dev Dashboard app, the HubSpot project `agp-crm-sync`, and the Paddle sandbox prices. Rename them in each provider when convenient. Paddle names update when `pnpm --filter @acknowleg/workers paddle:setup` runs again or are edited in the dashboard; the HubSpot app needs a project upload.

## Consequences
- The rename was verified by the full gates on 2026-12-04: install, `db:generate`, typecheck, lint, prettier, 332 unit tests, 203/203 integration tests, and 21 e2e passed (2 skipped).
- `agp` still appears in the database and in the kept identifiers above. New code must not introduce new `agp` names; use `acknowleg` or a neutral name.
