# Module E — Pages and Content Intelligence (PGS)

_Last updated: 2026-11-29 · Owner: Product · Status: all features Planned_

## 1. Purpose

Maintain a complete, categorized inventory of the customer's website pages. Join each page to its AI visibility, citations, crawler activity and search performance, and say which pages to create, fix or refresh.

**Primary users:** content leads and SEO/AEO specialists (what to fix or write), web managers (page health), product marketers (comparison and alternatives coverage).

**Place in the shared intelligence graph:** Module E owns the **content / page** node. It joins citations (A) and crawler events (D) to URLs, connects to search data (GSC via K), and hands recommendations to Content Studio (H) and the Opportunity Engine (I).

## 2. Feature inventory

| ID | Feature | Status | Phase | Complexity | Depends on | Data source / provider |
| --- | --- | --- | --- | --- | --- | --- |
| PGS-001 | Automatic sitemap discovery | Tested (robots.txt `Sitemap:` + /sitemap.xml; indexes; gzip) | 5 (early candidate) | S | websites, safe fetcher | robots.txt `Sitemap:` + common paths |
| PGS-002 | Website crawling | Planned | 5 | L | jobs, safe fetcher | Our crawler (measured) |
| PGS-003 | URL inventory | Tested (from sitemaps; new/removed across runs; optional daily/weekly automatic refresh; 5,000-page limit; no canonical resolution yet) | 5 | M | PGS-001/002 | Derived |
| PGS-004 | Page categorization | Partial (URL rules, labelled; LLM classification pending) | 5 | M | PGS-003, PGS-CAT | URL rules + LLM classification (labelled) |
| PGS-005 | Page-level AI visibility | Planned | 5 | M | VIS-009, PGS-003 | Derived from citations |
| PGS-006 | Citation tracking by page | Planned | 5 | S | VIS-012 | Derived |
| PGS-007 | Search visibility | Planned | 5 / 8 | M | GSC integration | Google Search Console (customer-supplied) |
| PGS-008 | Keyword analysis | Planned | 5 | M | GSC, licensed keyword data | GSC / licensed data |
| PGS-009 | Search intent | Planned | 5 | S | PRM-005 | LLM classification |
| PGS-010 | Page health | Planned | 5 | M | PGS-002, CRW-020 | Crawl results |
| PGS-011 | Content freshness | Planned | 5 | S | page snapshots | lastmod, content hash, visible dates |
| PGS-012 | Technical SEO | Planned | 5 | M | PGS-002 | Crawl analysis |
| PGS-013 | AI accessibility | Planned | 5 | M | CRW-015/016/017 | Audit results |
| PGS-014 | Internal-link analysis | Planned | 5 | M | PGS-002 | Link graph from crawl |
| PGS-015 | External citations (outbound and inbound mentions) | Planned | 5 | M | PGS-002, VIS-009 | Crawl + citation data |
| PGS-016 | Content gaps | Partial (rule-based: competitor comparison pages, core page types, weak prompts without a matching URL; topic clusters and LLM rationales pending) | 5 | L | PRM-008, PGS-004, VIS-005 | Derived |
| PGS-017 | Missing page discovery | Planned | 5 | M | PGS-016, CMP-G09 | Derived |
| PGS-018 | Duplicate content detection | Planned | 5 | M | PGS-002 | Content hashing / similarity |
| PGS-019 | Thin-content detection | Planned | 5 | S | PGS-002 | Word count + boilerplate removal |
| PGS-020 | Page optimization recommendations | Planned | 5 | L | PGS-010..019 | Rules + LLM (labelled) |
| PGS-021 | Citation decay (by page) | Planned | 5 | S | VIS-014 | Derived |
| PGS-022 | Page refresh suggestions | Planned | 5 | M | PGS-011, PGS-021 | Derived |
| PGS-023 | Competitor citation opportunities | Planned | 5 | M | VIS-013, CMP-004 | Derived |
| PGS-CAT | Page category taxonomy: product, pricing, feature, landing, comparison, alternatives, blog article, help documentation, FAQ, case study | Planned | 5 | S | — | System defaults |
| PGS-CAT-C | Custom page categories | Planned | 5 | S | PGS-CAT | User configuration |

## 3. Feature group specs

### 3.1 Discovery, crawling and inventory (PGS-001, 002, 003)

- **Description:** Discover sitemaps, crawl the site within configured limits, and maintain a deduplicated URL inventory with canonical resolution.
- **User:** SEO specialist, web manager.
- **Journey:** User adds a website (domain verification optional at first, required for deep crawls above a page threshold) → sitemaps are discovered → the user confirms crawl scope (include/exclude patterns, max pages) → crawl job runs with visible progress → inventory appears.
- **Inputs:** domain, include/exclude patterns, max pages, cadence.
- **Outputs:** `pages` (website, url, canonical_url, status, category, first_seen, last_crawled), `page_snapshots` (content hash, title, headings, word count, links, structured data summary; HTML in object storage), `crawl_jobs`.
- **Data:** `websites`, `pages`, `page_snapshots`, `crawl_jobs`, `job_runs`.
- **API:** `POST /api/v1/orgs/{orgId}/websites`; `POST /api/v1/orgs/{orgId}/websites/{id}/crawls`; `GET .../crawls/{crawlId}`; `GET /api/v1/orgs/{orgId}/pages?websiteId&category&status&q`.
- **Dependencies:** jobs, storage, safe fetcher, entitlements (page limits).
- **Permissions:** `website:write`, `page:read`.
- **Acceptance criteria:**
  1. Crawls are resumable and idempotent; recrawling an unchanged page stores no new snapshot.
  2. Per-domain concurrency and rate limits apply. Crawl stops at the entitlement page limit, and the reason is shown.
  3. URL normalization and canonical handling dedupe trailing slashes, case of host, tracking params and `rel=canonical`.
  4. Crawl progress (discovered, fetched, failed) is visible while running. Failures list status and reason.
  5. The fetcher has SSRF protection (no private IPs), redirect caps, size and time limits, and an identified user agent.
- **Testing:** normalization tests; crawler integration test against a local fixture site; resumability test; SSRF tests.
- **External requirements:** none (public web). Optional domain verification via DNS TXT or file.
- **Complexity:** L.

### 3.2 Categorization (PGS-004, PGS-CAT, PGS-CAT-C)

- **Description:** Assign each page a category from the taxonomy or a custom category.
- **Method:** URL-pattern rules first (deterministic, user-editable), then LLM classification for the remainder (labelled with confidence), with user override.
- **API:** `/api/v1/orgs/{orgId}/page-categories` (CRUD); `PATCH /api/v1/orgs/{orgId}/pages/{id}` (category override); `POST .../pages/categorize` (batch job).
- **Permissions:** `page:write`.
- **Acceptance criteria:** 1. Overrides persist through recrawls. 2. Each page shows how its category was assigned (rule, model or user). 3. Custom categories are org-scoped.
- **Complexity:** M.

### 3.3 Page performance in AI and search (PGS-005 to PGS-009, PGS-021)

- **Description:** Per-page AI citations (count, engines, prompts, trend, decay) and search metrics (clicks, impressions, position, top queries from GSC).
- **API:** `GET /api/v1/orgs/{orgId}/pages/{id}/visibility`; `GET .../pages/{id}/search`.
- **Permissions:** `page:read`, `visibility:read`.
- **Acceptance criteria:**
  1. Citation-to-page matching uses normalized URL plus canonical. Unmatched own-domain citations are listed as "not in inventory".
  2. Search metrics show GSC as their source with the date range and GSC data lag.
  3. AI citation and search visibility are separate columns, never blended into one score without disclosure.
- **Complexity:** M.

### 3.4 Health, technical SEO and AI accessibility (PGS-010 to PGS-015, PGS-018, PGS-019)

- **Description:** Per-page issues: status codes, redirect chains, noindex, canonical conflicts, missing titles and descriptions, heading structure, structured data, JS dependence, bot accessibility, internal links (orphans, depth), outbound citations, duplicates, thin content, freshness.
- **Outputs:** `page_audits` with issue codes (stable catalogue), severity and evidence.
- **API:** `GET /api/v1/orgs/{orgId}/pages/{id}/audit`; `GET /api/v1/orgs/{orgId}/websites/{id}/issues?code&severity`.
- **Permissions:** `page:read`.
- **Acceptance criteria:**
  1. Every issue has a stable code, a severity, a plain-language explanation, affected element evidence and a fix suggestion.
  2. Duplicate detection reports similarity score and the duplicate set.
  3. The thin-content threshold is configurable per category (e.g. a pricing page vs a blog post).
- **Testing:** fixture HTML per issue code; link-graph tests (orphan detection, depth).
- **Complexity:** M.

### 3.5 Gaps, missing pages and recommendations (PGS-016, 017, 020, 022, 023)

- **Description:** Compare prompt topics, competitor coverage and the product graph with the page inventory to find gaps. Examples: no "X vs Competitor" comparison page; no pricing FAQ; an outdated feature page losing citations; competitors cited on prompts we target.
- **Outputs:** recommendation records (type create/refresh/optimize, target page or proposed page, rationale, evidence ids, expected impact, confidence). They can be converted into Content Studio briefs (H) or Opportunities (I).
- **API:** `GET /api/v1/orgs/{orgId}/pages/recommendations`; `POST .../recommendations/{id}/convert` (to brief or task).
- **Permissions:** `page:read`, `content:write` (convert).
- **Acceptance criteria:**
  1. Every recommendation lists the evidence (prompts, answers, citations, competitor pages, audit issues) that produced it.
  2. "Expected impact" is qualitative (high/medium/low) with rationale until we have experiment data (Module H experiments). No invented traffic numbers.
  3. Dismissed recommendations are not re-raised unless the evidence changes materially.
- **Testing:** gap-rule tests on fixture inventories; grounding tests for LLM-written rationales.
- **Complexity:** L.

## 4. Honesty and data-integrity rules

1. Page AI visibility comes only from recorded citations and mentions (Module A) with their collection method. It is never estimated from crawl or search data.
2. Search metrics come from the customer's GSC or licensed data, with source and date range shown.
3. Recommendations show evidence and never promise specific ranking or traffic outcomes.
4. LLM-assigned categories and intents are labelled as such.

## 5. Open questions and risks

- Crawl cost for large sites (100k+ URLs) needs sampling strategies and entitlement-based limits.
- Domain-ownership verification policy for deep crawls and log ingestion.
- JS-rendered crawling is expensive. Default to raw HTML and render on demand or by sample.
- GSC integration (Module K) is a dependency for search visibility. Phase 5 may ship AI-only page views first.
