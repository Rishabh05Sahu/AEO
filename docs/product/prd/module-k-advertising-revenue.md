# Module K — Advertising (ADV) and Revenue Intelligence (REV)

## 1. Purpose
Close the loop from AI discovery and marketing actions to paid media performance and business outcomes — visitors, leads, pipeline, revenue.

- **Users:** performance marketers, demand-gen leads, RevOps, CMOs.
- **Graph connection:** the tail of the shared graph — `… → pages → website traffic → leads → pipeline → revenue → recommended action`. Attribution records reference prompts, content, campaigns and AI referrers.

**Principles**
- **Read and write are separate permissions and separate OAuth scopes.** Read connections never request write scopes.
- Campaign execution is only offered when the provider API and the customer's credentials support it — never claimed otherwise.
- Attribution is reported in three explicit classes: **direct** (last-touch AI-referred session converting), **assisted** (AI-referred touch anywhere in the journey before conversion), **influenced pipeline** (opportunities on accounts with any AI-referred or AI-content touch in the lookback window). The class is shown on every number.

## 2. Feature inventory — Advertising

| ID | Feature | Status | Phase | Complexity | Depends on | Data source / provider |
| --- | --- | --- | --- | --- | --- | --- |
| ADV-01 | Google Ads connection & reporting | Partial (report import; API sync Blocked on developer token) | 11 | L | INT framework | Google Ads API |
| ADV-02 | Meta Ads connection & reporting | Partial (report import; API Blocked on Meta App Review) | 11 | L | INT | Meta Marketing API |
| ADV-03 | LinkedIn Ads connection & reporting | Partial (report import; API Blocked on LinkedIn MDP access) | 11 | L | INT | LinkedIn Marketing API |
| ADV-04 | OpenAI Ads (where available and permitted) | Blocked (no official advertiser API) | 11+ | M | INT | Only if an official advertiser API exists — else Blocked |
| ADV-05 | Campaign reporting | Tested (ADR 0028) | 11 | M | ADV-01..03 | Provider APIs |
| ADV-06 | Ad group reporting | Planned | 11 | M | ADV-05 | Provider APIs |
| ADV-07 | Ad creative generation | Tested (ADR 0038; copy for Meta, Google RSA, LinkedIn; draft-only, no images) | 11 | M | AI provider, COL skills | LLM (draft only) |
| ADV-08 | Competitor advertising research | Partial (ADR 0038; Meta Ad Library API for EU/UK delivery + manual capture and library links elsewhere; Google and LinkedIn have no API; live Meta sync not yet verified) | 11 | L | CMP | Public ad libraries (e.g. Meta Ad Library API, Google Ads Transparency) per terms |
| ADV-09 | Impressions | Tested | 11 | S | ADV-05 | Provider APIs |
| ADV-10 | Clicks | Tested | 11 | S | ADV-05 | Provider APIs |
| ADV-11 | CPC | Tested | 11 | S | ADV-05 | Derived |
| ADV-12 | CPM | Tested | 11 | S | ADV-05 | Derived |
| ADV-13 | CTR | Tested | 11 | S | ADV-05 | Derived |
| ADV-14 | Conversions | Tested | 11 | S | ADV-05 | Provider APIs |
| ADV-15 | CPA | Tested | 11 | S | ADV-14 | Derived |
| ADV-16 | ROAS | Tested (when the report has conversion value) | 11 | M | ADV-14, REV | Derived (needs revenue values) |
| ADV-17 | Campaign optimization recommendations | Tested (rules ads-rules-v1, labelled) | 11 | L | ADV-05 | Rules + AI (labelled) |
| ADV-18 | Budget suggestions | Tested (rule-based) | 11 | M | ADV-17 | Rules + AI |
| ADV-19 | Audience suggestions | Planned | 11 | M | ADV-17 | Rules + AI |
| ADV-20 | Approved campaign modifications | Partial (approval + execute-once + audit tested; live writers Blocked on credentials) | 11 | L | approvals, write scopes | Provider APIs (write) |
| ADV-21 | Advertising alerts | Tested | 11 | M | ADV-05, notifications | Own metrics |

## 3. Feature inventory — Revenue

| ID | Feature | Status | Phase | Complexity | Depends on | Data source / provider |
| --- | --- | --- | --- | --- | --- | --- |
| REV-01 | Google Analytics 4 integration | Planned | 12 | L | INT | GA4 Data API |
| REV-02 | Google Search Console integration | Planned | 5 | M | INT | Search Console API |
| REV-03 | HubSpot integration | Tested (OAuth connector, read-only contact and deal sync; verified live 2026-12-04, ADR 0030) | 12 | L | INT | HubSpot CRM API |
| REV-04 | Salesforce integration | Partial (contact and deal CSV export import; API connector not built) | 12 | XL | INT | Salesforce REST API |
| REV-05 | Pipedrive integration | Partial (contact and deal CSV export import; API connector not built) | 12 | M | INT | Pipedrive API |
| REV-06 | Stripe / billing-platform integration | Planned | 12 | M | INT | Stripe API |
| REV-07 | Website event tracking (first-party script/server events) | Tested (first-party `/t.js` script and `/api/t` collect endpoint, ADR 0030) | 12 | L | PLT | Own tracking endpoint |
| REV-08 | AI-referred visitors | Tested (sessions classified by `channels-v1`; assistant by referrer or utm_source) | 12 | M | REV-01 or REV-07 | Referrer classification |
| REV-09 | AI-assisted conversions | Tested (assisted class of `ai-touch-v1`) | 12 | M | REV-08 | Derived |
| REV-10 | Leads | Tested (from CRM CSV or HubSpot sync) | 12 | M | CRM | CRM |
| REV-11 | Qualified leads | Tested (stage beyond lead, or has a deal) | 12 | M | REV-10 | CRM lifecycle stages |
| REV-12 | Demo bookings | Planned | 12 | S | REV-07 / CRM | Events / CRM |
| REV-13 | Opportunities | Tested (deals from CRM) | 12 | M | CRM | CRM |
| REV-14 | Pipeline | Tested (open pipeline per attribution class and currency) | 12 | M | REV-13 | CRM |
| REV-15 | Closed revenue | Tested (won deals and closed revenue per class and currency, never blended) | 12 | M | CRM / Stripe | CRM, billing |
| REV-16 | Cost per qualified lead | Planned | 12 | M | REV-11, ADV | Derived |
| REV-17 | Content contribution | Partial (contribution by landing page and assistant; not by Content Studio item) | 12 | L | CNT, REV-09 | Derived |
| REV-18 | Prompt contribution | Planned | 12 | L | PRM, REV-09 | Derived (modelled — labelled) |
| REV-19 | Campaign contribution | Planned | 12 | M | ADV, REV-09 | Derived |
| REV-20 | Attribution classes: direct / assisted / influenced | Tested (`ai-touch-v1`, with lookback and evidence) | 12 | L | REV-08..15 | Derived |

## 4. Feature group specs

### 4.1 Ad account connection & reporting (ADV-01..06, 09..16)
- **Description:** OAuth connect ad accounts read-only; daily sync of campaigns, ad groups, ads and metrics.
- **Journey:** Integrations → Advertising → *Connect Google Ads* (read scopes) → select accounts → initial backfill job → Advertising dashboard with metrics by campaign/date.
- **Inputs:** OAuth grant, account selection, backfill window. **Outputs:** normalized `ad_metrics` by day, derived CPC/CPM/CTR/CPA/ROAS.
- **Data:** `ad_accounts`, `campaigns`, `ad_groups`, `ads`, `ad_metrics` (partitioned by date), `integrations`, `integration_credentials` (KMS-encrypted), `sync_jobs`.
- **API:** `GET /api/v1/orgs/{orgId}/ads/accounts`, `GET …/ads/campaigns`, `GET …/ads/metrics?groupBy&from&to`.
- **Permissions:** `ads:read`, `integration:manage`.
- **Acceptance:** 1. Derived metrics computed from stored base metrics with documented formulas; division by zero yields null, not 0. 2. Currency stored per account; no silent conversion. 3. Sync is incremental, idempotent, rate-limit aware, and records last successful sync. 4. Token refresh failures mark the integration unhealthy and notify admins.
- **Testing:** formula unit tests, mapping tests with recorded fixtures, sync idempotency integration tests.
- **External providers:** Google Ads API (developer token required), Meta Marketing API (app review), LinkedIn Marketing API (partner access). Consult current official docs; mark Blocked until access is granted.
- **Complexity:** L each.

### 4.2 Recommendations & creative (ADV-07, 08, 17..19, 21)
- **Description:** Rule-based and AI recommendations (pause low performers, budget reallocation, audiences), ad copy drafts, competitor ad research, alerts.
- **Acceptance:** 1. Each recommendation shows the metrics and threshold behind it. 2. Generated creatives are drafts; nothing is pushed automatically. 3. Competitor ad research uses only official/public ad libraries under their terms.
- **Permissions:** `ads:read`; creative drafts `content:write`.
- **Complexity:** L.

### 4.3 Approved campaign modifications (ADV-20)
- **Description:** Apply a change (budget, status, bid) through the provider API after approval.
- **Journey:** Recommendation → *Propose change* → diff preview → approval request → approver approves → job executes with idempotency key → result recorded → audit log.
- **API:** `POST …/ads/changes` (proposal), `POST …/approvals/{id}/decision`, `GET …/ads/changes/{id}`.
- **Permissions:** `ads:write` (propose), `ads:approve` (approve); integration must hold write scope (separate connection upgrade).
- **Acceptance:** 1. Without write scope the action is not shown and the API returns 403 `capability_unavailable`. 2. Changes never auto-retry after ambiguous provider errors. 3. Every change has before/after values stored and an audit entry. 4. Approver cannot be the proposer when the org's four-eyes policy is enabled.
- **Testing:** approval-bypass security tests, idempotency tests, provider contract fixtures.
- **Complexity:** L.

### 4.4 Revenue integrations & tracking (REV-01..07)
- **Description:** Connect analytics, CRM and billing; first-party event tracking endpoint for page views/conversions with AI-referrer classification.
- **Data:** `attribution_events` (partitioned), `leads`, `opportunities`, `conversions`, `revenue_events`, `integrations`, `sync_jobs`.
- **API:** `POST /api/v1/track` (public, write-only key, rate-limited), `…/revenue/integrations`, sync status endpoints.
- **Permissions:** `revenue:read`, `integration:manage`; tracking key scoped to `events:write` only.
- **Acceptance:** 1. Tracking endpoint accepts only the org's public key and allowed origins; payload validated with Zod; no PII beyond configured fields. 2. CRM sync maps lifecycle stages via configurable mapping. 3. Consent signals honoured (no tracking without consent where configured).
- **External providers:** GA4 Data API, Search Console API, HubSpot, Salesforce, Pipedrive, Stripe — official APIs only.
- **Complexity:** XL overall.

### 4.5 Attribution & contribution (REV-08..20)
- **Description:** Classify sessions as AI-referred (known AI referrers/UTMs, documented list), join sessions → leads → opportunities → revenue, compute direct/assisted/influenced metrics and contribution by content, prompt and campaign.
- **Outputs:** funnel metrics per period, attribution class, contribution tables, cost per qualified lead.
- **API:** `GET …/revenue/funnel`, `GET …/revenue/contribution?dimension=content|prompt|campaign&model=direct|assisted|influenced`.
- **Acceptance:** 1. Every revenue figure is labelled with its attribution class and lookback window. 2. Prompt contribution is labelled **modelled**, since AI conversations are not directly observable. 3. Totals across classes are never summed into a single "AI revenue" number. 4. Results reproducible for a fixed data snapshot.
- **Testing:** attribution model unit tests with synthetic journeys, referrer classification tests, cross-tenant tests.
- **Complexity:** L.

## 5. Risks / open questions
- Ad platform API access requires approvals (developer token, app review) — schedule early.
- AI referrers are partially hidden (no referrer, app traffic); report undercount honestly.
- Privacy/consent (GDPR/UK GDPR) for tracking; DPA required.
- Open: identity resolution approach (cookie, CRM email hash) and its consent requirements.
