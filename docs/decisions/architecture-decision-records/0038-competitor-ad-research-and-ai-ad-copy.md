# ADR 0038 — Competitor ad research and AI ad copy

**Status:** Accepted · 2026-12-04

## Context
Paid ads are import-only today: CSV reports, metrics, rule recommendations and approval-gated budget changes (ADR 0028). Live Google, Meta and LinkedIn sync waits on approvals the account owner has to obtain. Two features need no such approval: seeing what competitors advertise (ADV-08) and drafting ad copy from the brand's own facts (ADV-07).

Public sources, as researched on 2026-12-04:
- **Meta Ad Library API** (`ads_archive`) returns commercial ads only when they were delivered to the EU or UK, for the past year. It needs a developer app, identity verification and acceptance of the Ad Library API terms. User tokens are long-lived but expire after about 60 days.
- **Google Ads Transparency Center** has no API. Its BigQuery dataset covers the EEA and Turkey only and holds no ad text.
- **LinkedIn Ad Library** has no API.
- Scraping any of these breaks their terms and product principle 3 ("Respect the sources").

## Decision
**Competitor ad research (ADV-08)**
- Ads come from two sources only, and each stored ad records which one (`source`):
  - `meta_ad_library_api`: synced daily for a competitor's Facebook page ids and the EU/UK countries chosen.
  - `manual`: saved by a member from any public library in any market, with an optional screenshot. The screenshot's type is checked by its bytes (PNG/JPEG/WebP, at most 5 MB) and it is served only to members, through an authorized route.
- For every market, the page shows **links** to each competitor in the Meta, Google and LinkedIn libraries. The app never fetches those pages.
- The Meta client sends the token as a Bearer header. It never follows Meta's `next` link and never stores `ad_snapshot_url`, because both embed the token. Paging is rebuilt from the cursor, and every response is redacted before it is stored as provenance.
- Expired or invalid tokens and bad requests are not retried. Rate limits and outages are. The failure reason is shown on the competitor's page.
- Insights are counted by code (rules `competitor-ads-v1`): active ads (only known for library ads), new ads in 7 and 30 days, ads running 30 days or more, top landing domains, headlines, placements and languages. Each count keeps the ids of the ads behind it.
- After the first sync, new library ads raise the alert `competitor.ads_new`, which also feeds webhooks.

**AI ad copy (ADV-07)**
- Platforms: Meta (Facebook/Instagram), Google Search responsive search ads, and LinkedIn sponsored content. Copy only; no images.
- The evidence pack is built by code:
  - FactCheck claims (C…);
  - the brand description (B1);
  - the landing page text (L1–L6), read only when robots.txt allows. The landing page must be on the brand's domain.
- With fewer than 3 evidence items, the set ends `insufficient_evidence` and no model is called.
- The model call goes through `meteredModelCall`, so budget checks, the stored raw response and usage metering work as for battlecards.
- Code then verifies every variant:
  - **Dropped:**
    - a field over the platform's hard limit (RSA headlines at most 30 characters and descriptions at most 90; Meta headline at most 40; and so on);
    - required text missing;
    - a duplicate;
    - a run of six or more words copied from a competitor ad given as context.
  - **Removed line by line:** individual RSA headlines or descriptions over the limit.
  - **Flagged, kept for the reviewer:**
    - numbers not found in the cited evidence;
    - risky wording ("guaranteed", "#1", "best" …);
    - personal-attribute phrasing;
    - text over the recommended length;
    - an invalid call to action, which is replaced.
- Drafts are labelled "AI draft: review before running". Approving or rejecting needs `ads:approve`. Approved variants can be copied, or exported as CSV (Google Ads Editor columns for RSAs). The CSV is formula-injection safe. Nothing is sent to an ad platform.

**Data:** migration `20261204130000_competitor_ads` adds:
- `competitor_ad_sources`, `competitor_ads`, `ad_creative_sets` and `ad_creative_variants`, all with forced RLS by organization;
- a scheduler read policy on `competitor_ad_sources` for the dispatcher;
- no DELETE grant on the creative tables.

## Consequences
- Outside the EU/UK, competitor ad research is manual capture plus links. This is stated plainly in the UI. It is not a gap to "fix" by scraping.
- Automatic collection needs `META_AD_LIBRARY_ACCESS_TOKEN`, which the operator obtains and renews about every 60 days. Without it, manual capture, links and AI copy all work.
- The Bearer-header form of Graph API auth is not yet verified with a live token; switch to the query parameter (still redacted) if Meta rejects it.
- Configuration: `META_AD_LIBRARY_ACCESS_TOKEN`, `META_GRAPH_VERSION` (default `v24.0`) and `GEMINI_ADS_MODEL` (default `gemini-2.5-flash`).
