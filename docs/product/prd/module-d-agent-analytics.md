# Module D — Agent Analytics and Website Intelligence (CRW)

_Last updated: 2026-11-29 · Owner: Product · Status: all features Planned_

## 1. Purpose

Show how AI crawlers and agents actually interact with the customer's website, whether the site is technically accessible to them, and how much human traffic arrives from AI platforms.

**Primary users:** technical SEO / web engineering (crawl health, blocking, rendering), marketing ops (AI referral traffic), growth leads (crawler-to-revenue view).

**Place in the shared intelligence graph:** Module D owns the **crawler** and **referral traffic** nodes: `… content (E/H) → crawler_events → AI referral visits → conversions (K)`.
Crawler visits, indexing, citations and recommendations are **separate facts**. Module D records visits and accessibility only. It never infers indexing or citation from a visit.

## 2. Feature inventory

| ID | Feature | Status | Phase | Complexity | Depends on | Data source / provider |
| --- | --- | --- | --- | --- | --- | --- |
| CRW-001 | AI crawler identification | Tested (user-agent registry over uploaded logs) | 5 | M | CRW-009/010, crawler registry | User-agent registry (maintained), logs (measured) |
| CRW-002 | Verified bot detection | Tested (published IP ranges: OpenAI, Google, Perplexity, Microsoft; others reported as unverifiable) | 5 | M | CRW-001 | Published IP ranges / reverse DNS per operator |
| CRW-003 | Bot activity monitoring | Tested (from uploaded logs) | 5 | M | CRW-001 | Logs |
| CRW-004 | Crawl frequency | Partial (daily counts; no frequency chart yet) | 5 | S | CRW-003 | Derived |
| CRW-005 | URL-level crawl history | Partial (top paths per crawler; no per-URL history view yet) | 5 | S | CRW-003, pages | Derived |
| CRW-006 | Successful and failed requests | Tested (status classes per crawler) | 5 | S | CRW-003 | Logs (status codes) |
| CRW-007 | Blocked crawler detection | In development (robots.txt evidence only) | 1–5 | M | CRW-006, CRW-017 | Logs + robots.txt + WAF events |
| CRW-008 | Response-time monitoring | Planned | 5 | S | CRW-003 | Logs (where provided) |
| CRW-009 | CDN log ingestion | Blocked (needs customer CDN access) | 5 | L | integrations framework | Cloudflare, Fastly, Akamai, CloudFront, Vercel, GCP |
| CRW-010 | Hosting-log ingestion | Tested (Apache/nginx combined, plain or gzip, up to 10 MB; aggregates only, file deleted; ADR 0021) | 5 | M | storage, CRW-001 | Uploaded/streamed access logs (customer-supplied) |
| CRW-011 | AI referral traffic | Tested (AI-assistant referrers in uploaded logs; lower bound) | 5 | M | CRW-013 or GA4 | JS snippet / GA4 / logs (referrer) |
| CRW-012 | Referral analytics | Planned | 5 | M | CRW-011 | Derived |
| CRW-013 | Website event integration | Planned | 5 | M | tracking snippet / API | First-party events (measured) |
| CRW-014 | Conversion tracking | Planned | 5 / 8 | M | CRW-013, Module K | First-party events, CRM |
| CRW-015 | Crawlability audits | Planned | 5 | M | crawler worker | Our crawler (measured) |
| CRW-016 | JavaScript rendering audits | Planned | 5 | L | headless renderer worker | Raw HTML vs rendered DOM comparison |
| CRW-017 | Robots.txt checks | Tested (homepage path, 16 AI agents) | 1 | S | safe fetcher | Fetched robots.txt |
| CRW-018 | Sitemap analysis | Planned | 5 | S | PGS-001 | Fetched sitemaps |
| CRW-019 | Structured-data validation | Planned | 5 | M | crawler | JSON-LD/microdata parse + schema.org rules |
| CRW-020 | Page accessibility analysis | Planned | 5 | M | crawler | HTML analysis (status, noindex, auth walls, size) |
| CRW-021 | Content freshness | Planned | 5 | S | page snapshots | Last-modified, sitemap lastmod, content hash |
| CRW-022 | Page performance | Planned | 5 | M | crawler | Measured TTFB / size; optional CrUX/PSI API (public) |
| CRW-023 | Crawler alerts | Planned | 5 | M | CRW-003, notifications | Derived |
| CRW-024 | Page-level bot activity | Partial (top paths per crawler) | 5 | S | CRW-005 | Derived |
| CRW-025 | AI crawler accessibility recommendations | Planned | 5 | M | CRW-007/015/016/017 | Derived rules |
| CRW-INT-01 | Cloudflare integration | Planned | 5 | M | CRW-009 | Cloudflare Logpush / GraphQL Analytics API (per official docs) |
| CRW-INT-02 | AWS integration (CloudFront / ALB logs via S3) | Planned | 5 | M | CRW-009 | Customer S3 bucket with cross-account role |
| CRW-INT-03 | Akamai integration | Planned | 6+ | M | CRW-009 | DataStream 2 |
| CRW-INT-04 | Fastly integration | Planned | 6+ | M | CRW-009 | Real-time log streaming |
| CRW-INT-05 | Vercel integration | Planned | 5 | M | CRW-009 | Vercel log drains |
| CRW-INT-06 | Google Cloud integration | Planned | 6+ | M | CRW-009 | Cloud Logging sink / Pub/Sub |
| CRW-026 | Dynamic bot rendering (optional, advanced) | Planned — gated | 9+ | XL | CRW-016, security & policy review | Edge integration |

## 3. Feature group specs

### 3.1 Log ingestion and crawler identification (CRW-001, 002, 009, 010, CRW-INT-*)

- **Description:** Ingest request logs from CDNs and hosts, identify AI crawlers and agents (training crawlers, search crawlers, user-triggered fetchers), and verify them against operator-published IP ranges or reverse DNS.
- **User:** Technical SEO, web engineer.
- **Journey:** Integrations → Crawler Analytics → choose a provider → authorize (API token / log drain / cross-account role) → test connection → logs flow → the dashboard shows bots by operator within one ingestion cycle.
- **Inputs:** log records (timestamp, host, path, status, user agent, IP, bytes, response time, referrer).
- **Outputs:** `crawler_events` (org, website, ts, crawler_source, verified flag + method, url/page, status, response_ms, bytes), raw batches in object storage.
- **Data:** `crawler_sources` (registry: operator, bot name, purpose, UA patterns, verification method, IP range URL, last refreshed), `crawler_events` (time-partitioned), `integrations`, `integration_credentials`, `sync_jobs`.
- **API:** `POST /api/v1/orgs/{orgId}/websites/{id}/log-sources`; `POST /api/v1/orgs/{orgId}/websites/{id}/log-uploads` (pre-signed upload); `GET /api/v1/orgs/{orgId}/crawlers/events`; `GET /api/v1/crawler-sources` (global registry, read-only).
- **Dependencies:** integrations framework, jobs, storage, websites.
- **Permissions:** `integration:manage`, `crawler:read`.
- **Acceptance criteria:**
  1. Only bot traffic and aggregate human-referral counts are retained by default. IPs of non-bot visitors are not stored (or are truncated/hashed per the privacy policy).
  2. A UA claiming to be a known AI bot is marked `verified=true` only if IP/rDNS verification passes. Otherwise it is `unverified` or `spoofed`.
  3. Ingestion is idempotent per batch (re-delivery creates no duplicates).
  4. Each ingestion batch records counts, parse errors and lag. Integration health shows the last success.
  5. The crawler registry is versioned. Reclassification of history is an explicit job.
- **Testing:** UA/IP verification unit tests; parsers per log format with fixtures; idempotency integration tests; partition pruning query test.
- **External requirements:** official docs for each CDN's log export; operator IP range endpoints.
- **Complexity:** L.

### 3.2 Bot activity analytics and alerts (CRW-003 to CRW-008, CRW-023, CRW-024)

- **Description:** Activity by bot, operator, URL and status; crawl frequency; failed and blocked requests; response times; alerts.
- **API:** `GET /api/v1/orgs/{orgId}/crawlers/summary`, `/crawlers/urls`, `/crawlers/urls/{pageId}/history`, `/crawlers/alerts`.
- **Permissions:** `crawler:read`, `alert:write`.
- **Acceptance criteria:**
  1. "Blocked" is reported only with its evidence type: robots disallow, 403/401/429 responses, or WAF block events.
  2. Alerts are deduplicated per website, bot and condition per period.
  3. Rollups (hourly/daily) match raw-event recomputation.
- **Testing:** rollup correctness; alert rules.
- **Complexity:** M.

### 3.3 AI referral traffic and conversions (CRW-011 to CRW-014)

- **Description:** Identify human visits referred by AI platforms (by referrer domain and UTM conventions) and connect them to on-site events.
- **Inputs:** first-party tracking snippet events, GA4 (Module K), server logs.
- **Outputs:** `attribution_events` (session, source platform, landing page, ts, event type).
- **API:** `GET /api/v1/orgs/{orgId}/referrals/summary`; public ingestion endpoint `POST /api/v1/collect` (site key, rate-limited).
- **Permissions:** `analytics:read`, `integration:manage`.
- **Acceptance criteria:**
  1. Referral source mapping (e.g. chatgpt.com, perplexity.ai, gemini.google.com, copilot.microsoft.com) is configurable and versioned.
  2. Traffic with no referrer is not attributed to AI.
  3. The snippet respects consent signals and sets no third-party cookies.
- **Testing:** referrer classification tests; collect endpoint abuse tests (rate limit, payload validation).
- **External requirements:** GA4 API (Module K); consent requirements per region.
- **Complexity:** M.

### 3.4 Technical audits (CRW-015 to CRW-022, CRW-025)

- **Description:** Audit robots.txt, sitemaps, crawlability, JavaScript dependence, structured data, accessibility to bots, freshness and performance. Produce prioritized recommendations.
- **Journey:** User adds a website → robots and sitemap checks run immediately → a full audit runs on a schedule → issues are listed by severity with affected URLs and how to fix them.
- **Outputs:** `page_audits` (page, audit type, result, issues JSON, measured_at), recommendations.
- **API:** `POST /api/v1/orgs/{orgId}/websites/{id}/audits` (async); `GET .../audits/{auditId}`; `GET /api/v1/orgs/{orgId}/websites/{id}/robots`.
- **Permissions:** `website:read`, `website:write` (start audits).
- **Acceptance criteria:**
  1. Robots check reports per AI crawler (from the registry) whether it is allowed or disallowed for `/` and for key page types, citing the exact rule.
  2. The fetcher blocks private and link-local IPs (SSRF protection), follows ≤ 5 redirects, enforces size and time limits, and identifies itself with a documented user agent.
  3. The JS rendering audit reports content present in rendered DOM but absent in raw HTML (word-count delta, missing headings and links).
  4. Structured-data issues reference the schema.org type and property.
  5. Recommendations are rule-based, each linked to the evidence that triggered it.
- **Testing:** robots parser tests (wildcards, precedence, groups); SSRF tests; rendering diff tests on fixtures.
- **External requirements:** headless browser runtime in workers; optional Google PageSpeed Insights / CrUX API.
- **Complexity:** M (robots, sitemap, structured data), L (JS rendering).

### 3.5 Dynamic bot rendering (CRW-026, optional)

- **Description:** Serve pre-rendered HTML of the same content to crawlers that cannot execute JavaScript.
- **Gate:** requires security, technical and provider-policy review before any work starts.
- **Rule:** rendered output must be equivalent to what users see. **No bot-only or deceptive content** (cloaking). Equivalence is checked automatically and violations block serving.
- **Complexity:** XL. **Status:** Planned — gated.

## 4. Honesty and data-integrity rules

1. **Crawler visit ≠ indexing ≠ citation ≠ recommendation.** These are separate metrics from separate sources. No dashboard may imply one from another.
2. Unverified bot claims are shown as unverified.
3. Referral attribution is labelled direct (referrer-observed). Assisted or influenced attribution belongs to Module K and is labelled as such.
4. No deceptive bot-only content (§3.5).
5. Our own fetcher obeys robots.txt for competitor sites. For the customer's own site, audits run at the customer's request with a clearly identified user agent.

## 5. Open questions and risks

- Event volume: `crawler_events` will be the largest table. Monthly partitions plus rollups are needed from day one. ClickHouse trigger criteria are in ADR 0010.
- Privacy: log data may contain personal data (IPs, query strings). Requires a DPA, redaction at ingestion and region-aware retention.
- The crawler registry needs regular maintenance (new bots, changed IP lists): scheduled job plus manual review.
- Customer effort to configure CDN log export varies by provider. Start with Cloudflare, Vercel and AWS.
