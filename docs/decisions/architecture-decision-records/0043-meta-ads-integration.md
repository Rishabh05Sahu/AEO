# ADR 0043: Meta ads integration: spend sync, budget changes, Conversions API, Lead Ads, audiences

**Status:** Accepted · 2026-12-04 · connection and spend sync verified live on 2026-12-05 (development mode); other features tested against a simulated Graph API

## Context
Brands spend on Meta, and the plan (sales and ads phases) needs three things:
- live cost data, instead of CSV uploads;
- approved budget changes actually applied;
- real leads and customers fed back to Meta so it optimizes for them, plus Lead Ads and retargeting of AI-sourced leads.

Meta requires an app, Facebook Login and App Review for these permissions. Only the customer (the business) can obtain them.

## Decision
- **Connection (META-01).** An admin connects through Facebook Login with a signed, one-time, 10-minute state cookie, the same pattern as HubSpot.
  - Scopes: `ads_read`, `ads_management`, `business_management`, `leads_retrieval`, `pages_show_list`, `pages_read_engagement`, `pages_manage_metadata`.
  - The code is exchanged for a short-lived token, then a long-lived one (about 60 days), stored encrypted per organization. Granted permissions are read back from `/me/permissions` and stored.
  - Tokens travel only in the `Authorization` header, never in URLs. Error text is redacted.
  - An expired or revoked token marks the connection for reconnection; long-lived tokens cannot be refreshed without the user.
- **Spend sync (META-02).** The admin links ad accounts (`act_…`). Each becomes an API-sourced `ad_accounts` row.
  - A daily dispatcher (03:30 UTC) and "Sync now" read campaign Insights for the last 28 days, by day, and replace those days, because Meta restates recent days.
  - Spend strings become exact micros, never floating point.
  - Conversions count only Meta's aggregated `lead`, `purchase` and `complete_registration` actions, so pixel and on-Meta variants are not counted twice.
  - Everything downstream (Ads tab, recommendations, Results) is unchanged.
- **Budget changes (META-03).** Approved changes for linked accounts go to the campaign with exactly that name, converted to the currency's minimum unit (INR paise, JPY yen).
  - Absolute budgets make retries harmless.
  - Duplicate names, missing campaigns and ad-set budgets are refused with the reason.
  - Report-import accounts stay "blocked", as before.
- **Conversions API (META-04).** Off by default. An admin with customer-data rights sets the pixel (dataset) id, and optionally a test event code.
  - A captured website lead sends `Lead` (`action_source=website`).
  - Marking a lead qualified or won sends `QualifiedLead` or `ConvertedLead` (`system_generated`, `event_source=crm`), the CRM-events shape Meta's conversion-leads optimization uses.
  - Only SHA-256 hashes of normalized email, phone and name are sent. `event_id` = `<lead>:<event>` lets Meta deduplicate.
  - The result is stored on the lead.
- **Lead Ads (META-05).** The admin picks a page. The app subscribes it to `leadgen` with the page token, which is stored encrypted.
  - `POST /api/integrations/meta/webhook` verifies `X-Hub-Signature-256` (HMAC with the app secret) over the raw body. The `GET` endpoint answers Meta's verification challenge with `META_WEBHOOK_VERIFY_TOKEN`.
  - The webhook context (`app.meta_page`) can read only the connection of that page, to learn its organization, and cannot write.
  - A job then reads the lead with the page token and stores it as a `paid` lead. `(site_id, external_id)` is unique, so retries add nothing. Alerts and HubSpot push apply as for website leads.
- **Audience (META-06).** On request, a customer-list custom audience of the brand's AI-sourced leads (direct or assisted, not spam) is created on the first linked ad account and fully replaced (`usersreplace` session) on each sync, so deleted leads drop out. Only hashed emails are sent.

## Consequences
- **Tests:** an integration suite of 7 tests and unit tests against a fake Graph API covering every call above, including no raw personal data in events or audiences, no token in URLs, signature checks and duplicate webhooks. Nothing has run against Meta yet.
- **Facebook Login for Business** apps ask for permissions through a login configuration. `META_LOGIN_CONFIG_ID` switches the login URL from `scope` to `config_id`.
- **To go live:**
  - a Meta business account and app with these permissions approved in App Review (needs the public site and privacy policy);
  - Facebook Login redirect URI `<APP_URL>/api/integrations/meta/callback`;
  - Webhooks (Page → `leadgen`) at `<APP_URL>/api/integrations/meta/webhook`;
  - `META_APP_ID`, `META_APP_SECRET` and `META_WEBHOOK_VERIFY_TOKEN` set.
- **Not built:**
  - creating campaigns or ads;
  - ad-set budgets;
  - website custom audiences from the Meta pixel (the brand's own pixel does that);
  - value-based CRM events (deal amounts);
  - Google Ads and LinkedIn live connections.
