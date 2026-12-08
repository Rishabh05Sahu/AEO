# ADR 0040: Results by source: visits, leads and ad spend in one table, never blended across currencies

**Status:** Accepted · 2026-12-04

## Context
Brands want one answer to "which source brings customers, and at what cost?" The data already exists in three places:
- tracked visits with their channel (`channels-v1`);
- captured leads with the channel of the visit that sent the form (ADR 0039);
- imported ad reports with spend in micros per account currency (ADR 0028).

## Decision
- **Rows:**
  - one per AI assistant (ChatGPT, Perplexity, …);
  - one per ad platform (Google Ads, Meta, LinkedIn, other paid);
  - one per other channel (search, social, email, referral, direct, not tracked).
- **Columns:** visits, leads (spam excluded), qualified, won, spend, cost per lead, cost per won lead.
- **Matching paid visits to a platform:** by `utm_source` or the referrer, because visits keep no click ids. Untagged paid visits are "Other paid". The page tells users to tag their ads.
- **Money:** stays exact (BigInt micros). Spend is shown per currency. Cost per lead appears only when a row's spend is in one currency, and nothing is converted.
- **Computation:** read time (`results-v1`, a pure function with unit tests). At most 200,000 visits per request, flagged when reached.

## Consequences
- Organic AI rows show leads with no ad spend. The comparison with paid cost per lead is the point.
- Revenue per source needs deal amounts by channel, which CRM attribution (ADR 0030) provides only by AI class. This table counts won leads, not revenue.
- Imported spend is as fresh as the last report upload, until the ad APIs are connected.
