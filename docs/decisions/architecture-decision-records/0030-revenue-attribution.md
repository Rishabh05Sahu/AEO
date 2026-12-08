# ADR 0030 — Revenue attribution: first-party tracking, CRM exports, ai-touch-v1 classes

**Status:** Accepted · 2026-12-04

## Context
Phase 12 promises a funnel from AI-referred visits to closed revenue, labelled direct, assisted or influenced (DIF-02), and never blended into one number. Two inputs are needed:
- **who arrived from an AI assistant**: a referrer, or the `utm_source=chatgpt.com` that ChatGPT appends;
- **which of those people became leads and deals** in the customer's CRM.

GA4, HubSpot, Salesforce, Pipedrive and Stripe connections each need an account or app review the customer or we must obtain. A first-party script and CSV exports need neither.

## Decision
- **First-party tracking (REV-01).**
  - `/t.js` with a public site key (`agp_pk_…`). It stores a random visitor id in localStorage; there are no cookies and no fingerprinting.
  - Events go to `POST /api/t` as text/plain JSON (sendBeacon, so there is no CORS preflight).
  - The key is accepted only for pages on the site's allowed hosts, and from a matching `Origin`.
  - Browsers sending Global Privacy Control or Do Not Track are not tracked.
  - A per-process rate limit applies: 120 events/min per IP and key. A shared limiter comes with the AWS deployment.
- **Key context.**
  - `withTrackingKey` sets `app.tracking_key`.
  - A dedicated SELECT-only policy exposes that one `tracking_sites` row, nothing else.
  - Every write then runs in the site's tenant context.
- **Sessions (REV-03).**
  - A new session starts after 30 minutes idle, or when a page view names a different source (external referrer, utm or click id).
  - Navigation within the site never does.
  - Sessions store channel, assistant, landing path, utm, page views and conversions. Individual events are not stored.
- **Channel rules `channels-v1`.**
  - AI assistants come from the reviewed list shared with crawler analytics (ChatGPT, Perplexity, Gemini, Copilot, Claude, Meta AI, DeepSeek, Grok, You.com, Poe). They are matched by referrer host, or by `utm_source` given as a host or a name.
  - The other channels are paid (click ids or paid mediums), email, search, social, referral and direct.
  - Known blind spot: Google AI Overviews and AI Mode arrive as google.com, so they count as search. The UI says so.
- **Identity.**
  - `agp.identify(email)` and CRM imports hash emails with the site's random salt: `sha256(salt:normalized email)`.
  - Raw emails are never stored. An integration test scans contacts, visitors, imports and the audit log for them.
- **CRM exports (REV-05/06).**
  - Contacts and deals come as CSV from HubSpot, Salesforce or Pipedrive (column aliases), and are bulk-upserted with SQL `unnest`.
  - Contacts keep the earliest creation date.
  - A deal whose contact wasn't imported creates a minimal lead dated at the deal's creation.
  - Amounts stay in their own currency.
  - Only admins (`revenue:manage`) import, because the files carry customer data. Members read (`revenue:read`); viewers don't see revenue.
- **Model `ai-touch-v1` (DIF-02).** For each lead, look at the same person's tracked visits in the lookback window (default 90 days, 7–365), up to 1 hour after the CRM creation time:
  - **direct:** the converting (last) visit came from an AI assistant;
  - **assisted:** an earlier visit in the window did;
  - **influenced:** no AI visit was tracked, but the lead's "how did you hear about us" or source field names an assistant.

  Each fact stores its class, model, lookback, assistant, session, landing page and a sentence of evidence.
- **Recomputation.** The `revenue.attribute` job replaces a brand's facts. It is queued after each import, on "Recalculate" or a lookback change, and when a known lead identifies (bucketed per 10 minutes).
- **Report.**
  - The funnel covers leads created in the period, then qualified (stage beyond lead, or has a deal), open pipeline, won deals and closed revenue.
  - Each class has its own column, plus "all leads" for scale. There is no AI total.
  - Contribution by landing page and assistant, AI landing-page conversions, and a buyer journey per attributed deal.
  - Money is summed exactly in cents per currency and never across currencies.

## Consequences
- **Exit criterion met (2026-12-04).** The funnel was verified end to end with a connected HubSpot test account: a ChatGPT visit, then a HubSpot lead, then a won $9,900 deal, labelled direct.
- **HubSpot connector (amendment, 2026-12-04).**
  - One project-based, marketplace-distributed HubSpot app (`integrations/hubspot-app`). It requests read-only `crm.objects.contacts.read` and `crm.objects.deals.read`.
  - OAuth uses the versioned `2026-03` token and introspection endpoints; v1 is deprecated on 2027-02-16.
  - The token bundle (30-minute access token, refresh token) is encrypted per organization and refreshed under a row lock. A rejected refresh marks the connection for reconnection.
  - `crm.sync` pages through contacts and deals (100 per page, up to 20,000 each) and joins deals to contacts by association. It hashes emails in memory and writes through the same bulk upserts as CSV imports, then recomputes attribution.
  - A contact whose HubSpot original source is AI referrals counts as *influenced*. The raw value `AI_REFERRALS` is assumed from HubSpot's knowledge base and not yet confirmed against a real record.
  - New legacy (non-project) HubSpot apps can no longer be created, so the app is built and deployed with `@hubspot/cli`.
- **Not built:**
  - GA4, Salesforce, Pipedrive and Stripe connectors (HubSpot is built);
  - prompt-level contribution (it would be modelled, and must be labelled as such);
  - predictive visibility (gated by backtests).
- **Cross-device journeys join only through `identify`.** Visits before a person ever identifies on that browser are joined once they do.
- **Every tenant table checked:** a new isolation test asserts that every table with `organization_id` has RLS enabled and forced, with a policy.
