# Module C — Competitor Intelligence and SaaS Product Intelligence Graph (CMP)

_Last updated: 2026-11-29 · Owner: Product · Status: all features Planned_

## 1. Purpose

Show who wins AI recommendations instead of the customer, why they win, and what changed on competitors' sites, pricing, features and reviews.

**Primary users:** product marketers (positioning, battlecards), growth leads (competitive share of voice), sales enablement (comparisons), agency strategists.

**Place in the shared intelligence graph:** Module C owns the **competitor** and **product graph** nodes. It links answers (A) and prompts (B) to structured facts about products: features, pricing, integrations and claims. This lets the AI Growth Analyst (Module I) explain "why engine X recommends product Y" with evidence. Claim records are shared with Module F.

## 2. Feature inventory

### 2.1 Competitor intelligence

| ID | Feature | Status | Phase | Complexity | Depends on | Data source / provider |
| --- | --- | --- | --- | --- | --- | --- |
| CMP-001 | Competitor discovery | Tested (companies named in stored AI answers, verified names, measured answer counts, AI-estimated "likely competitor", track/dismiss; ADR 0017) | 2 (manual add) / 4 (discovery) | M | VIS-001 | Mentions in answers (measured), LLM suggestions (model-estimate), user input |
| CMP-002 | Competitor AI visibility | Tested | 2 | S | VIS-005 | Derived from answer snapshots |
| CMP-003 | Competitor share of voice | Tested | 2 | S | VIS-021 | Derived |
| CMP-004 | Competitor citation tracking | Tested | 3 | S | VIS-009 | Derived |
| CMP-005 | Competitor prompt overlap | Planned | 4 | M | PRM-018 | Derived |
| CMP-006 | Competitor content research | Planned | 4 | L | PGS-002 (crawler) | Public web crawl (robots-respecting) |
| CMP-007 | Competitor landing-page monitoring | Tested (watched URLs on the competitor domain, daily, robots.txt respected, HTML text only; ADR 0015) | 4 | M | page snapshots | Public web crawl |
| CMP-008 | Competitor pricing monitoring | Tested (plans from watched pricing pages: model cites lines, prices parsed by code; plan-level changes and alerts; ADR 0016) | 4 | L | CMP-007, CMP-G04 | Public pricing pages (extracted, verified) |
| CMP-009 | Competitor feature monitoring | Tested (features from watched features pages, cited lines verified by code, added/removed changes with alerts; ADR 0018) | 4 | L | CMP-007, CMP-G02 | Public product/feature pages |
| CMP-010 | Competitor integration monitoring | Tested (integrations from watched pages, literal integration matrix across competitors) | 4 | M | CMP-007, CMP-G05 | Public integration directories |
| CMP-011 | Competitor product changelog monitoring | Partial (changelog pages watched as text; no RSS or entry parsing yet) | 4 | M | CMP-007 | Public changelogs / RSS |
| CMP-012 | Competitor positioning analysis | Planned | 4 | M | CMP-007, CMP-G07 | LLM analysis of public pages (model-estimate) |
| CMP-013 | Competitor comparison pages | Planned | 4 | M | CMP-G09, Module H | Generated drafts from graph (Content Studio) |
| CMP-014 | Third-party review monitoring | Planned | 5+ | L | review-source integrations | G2/Capterra/TrustRadius via licensed or permitted APIs only |
| CMP-015 | Review analysis | Planned | 5+ | M | CMP-014 | LLM analysis (model-estimate) |
| CMP-016 | Competitor strengths and weaknesses | Planned | 4 | M | CMP-012, CMP-015, VIS-006 | Derived + LLM synthesis |
| CMP-017 | Competitive alerts | Tested (page, pricing, and feature/integration change alerts with opt-out) | 4 | M | CMP-007..011, notifications | Derived |
| CMP-018 | Historical competitor changes | Tested (snapshots on change, before/after evidence pages) | 4 | M | page snapshots | Stored snapshots |

### 2.2 SaaS Product Intelligence Graph (differentiator)

| ID | Feature | Status | Phase | Complexity | Depends on | Data source / provider |
| --- | --- | --- | --- | --- | --- | --- |
| CMP-G01 | Products (own and competitor) | Planned | 4 | S | brands, competitors | User input, extraction |
| CMP-G02 | Features | Partial (competitor features with evidence lines; own features and cross-competitor feature matching pending) | 4 | M | CMP-G01 | User input, extraction from public pages |
| CMP-G03 | Product packages / plans | Partial (competitor plans from pricing pages; own plans and user edits pending) | 4 | M | CMP-G01 | Pricing pages, user input |
| CMP-G04 | Pricing records (time-versioned) | Tested (per snapshot, with verbatim price line and evidence lines) | 4 | M | CMP-G03 | Pricing pages |
| CMP-G05 | Integrations | Tested (per competitor, time-versioned, with evidence lines) | 4 | M | CMP-G01 | Integration directories |
| CMP-G06 | Target audiences | Planned | 4 | S | CMP-G01 | User input, page analysis |
| CMP-G07 | Positioning statements | Planned | 4 | S | CMP-G01 | Page analysis |
| CMP-G08 | Product claims | Planned | 4 / 6 | M | CMP-G01, FCT-CE01 | Pages, docs (shared with Module F) |
| CMP-G09 | Competitor comparisons (feature matrix) | Partial (competitors' features grouped by meaning, own wording per cell, integration matrix; brand's own features and human corrections pending; ADR 0019) | 4 | M | CMP-G02..05 | Derived |
| CMP-G10 | Supporting evidence for every graph fact | Planned | 4 | M | evidence model | URL / document / snapshot references |
| CMP-G11 | Recommendation explanation ("why AI recommends X") | Planned | 5 | L | CMP-G01..10, VIS-001, VIS-009 | Derived; LLM synthesis grounded in graph |

## 3. Feature group specs

### 3.1 Competitor registry and discovery (CMP-001)

- **Description:** Maintain competitors per brand (name, domains, aliases, products) and suggest new ones.
- **User:** Marketer, product marketer.
- **Journey:** Brand setup → add competitors manually (Phase 2) → later, the "Suggested competitors" panel lists entities frequently co-mentioned in answers, with counts and example answers → user accepts.
- **Inputs:** name, primary domain, aliases.
- **Outputs:** `competitors` rows (org, brand, name, domains, aliases, status, source).
- **Data:** `competitors`, `brand_mentions` (unresolved entities).
- **API:** `GET|POST /api/v1/orgs/{orgId}/brands/{brandId}/competitors`; `PATCH|DELETE .../competitors/{id}`; `GET .../competitors/suggestions`.
- **Dependencies:** brands; VIS-001 for discovery.
- **Permissions:** `competitor:read`, `competitor:write`.
- **Acceptance criteria:**
  1. Competitor domains are validated and normalized. Duplicates within a brand are rejected.
  2. Suggestions show co-mention count, engines and ≥ 1 linked evidence answer.
  3. Competitor count is limited by entitlement.
  4. Archiving a competitor stops new tracking and keeps history.
- **Testing:** validation tests; tenant isolation; suggestion ranking tests on fixtures.
- **Complexity:** S (registry), M (discovery).

### 3.2 Competitive visibility (CMP-002 to CMP-005)

- **Description:** Competitor views of Module A metrics: visibility, SOV, citations and prompt overlap.
- **API:** reuses `/visibility/*` and `/citations/*` with `entity=competitor:{id}`; `GET /api/v1/orgs/{orgId}/competitors/{id}/overview`.
- **Permissions:** `visibility:read`, `competitor:read`.
- **Acceptance criteria:**
  1. No metric logic is duplicated: competitor metrics call the same domain services as brand metrics.
  2. Head-to-head views show identical answer sets for both entities (same prompts, engines and period).
- **Testing:** parity test (brand vs competitor computed through the same function).
- **Complexity:** S.

### 3.3 Competitor web monitoring (CMP-006 to CMP-012, CMP-017, CMP-018)

- **Description:** Periodically snapshot competitor landing, pricing, feature, integration and changelog pages, detect changes, extract structured facts, and alert.
- **Journey:** User adds URLs to monitor (or accepts discovered ones) → crawl jobs snapshot pages on a cadence → diffs are computed → extracted facts are proposed to the graph → user reviews → alerts fire for material changes.
- **Inputs:** URLs, cadence, page type.
- **Outputs:** `page_snapshots` (competitor-owned site), change events, proposed graph facts.
- **Data:** `websites` (owner_type competitor), `pages`, `page_snapshots`, `crawl_jobs`, `pricing_records`, `product_features`.
- **API:** `/api/v1/orgs/{orgId}/competitors/{id}/monitored-pages`; `/competitors/{id}/changes`.
- **Permissions:** `competitor:write` (configure), `competitor:read`.
- **Acceptance criteria:**
  1. The crawler respects robots.txt, identifies itself with a documented user agent, and rate-limits per domain.
  2. Unchanged content (by content hash after boilerplate removal) creates no new snapshot version.
  3. Extracted prices and features are stored as **proposed** until a user confirms or a confidence threshold is met. Each carries its source URL and snapshot.
  4. Alerts fire once per material change and include a before/after diff.
  5. Positioning analysis is labelled model-estimated.
- **Testing:** diff/hash tests; extraction tests against saved HTML fixtures; SSRF protection tests on the fetcher.
- **External requirements:** none beyond public web; respect site terms.
- **Complexity:** L.

### 3.4 Reviews (CMP-014, CMP-015)

- **Description:** Monitor third-party review sites and analyse themes.
- **Data:** `reviews` (source, product, rating, text excerpt, url, collected_at, collection method), `review_themes`.
- **API:** `/api/v1/orgs/{orgId}/reviews`.
- **Permissions:** `competitor:read`, `integration:manage` (connect sources).
- **Acceptance criteria:**
  1. Reviews are collected only through official APIs, licensed feeds or customer-supplied exports. No scraping that violates site terms.
  2. Stored review text respects source licence limits (excerpt-only if required).
- **External requirements:** partner agreements (G2, Capterra, TrustRadius …) — to be confirmed.
- **Complexity:** L.

### 3.5 Product Intelligence Graph (CMP-G01 to CMP-G10)

- **Description:** Structured, evidence-backed records of products, features, packages, pricing, integrations, audiences, positioning and claims for the customer's own products and competitors'.
- **User:** Product marketer (curator), AI Growth Analyst (consumer), Content Studio (comparison pages).
- **Journey:** User opens Products → sees own and competitor products → reviews proposed facts from crawls → confirms or edits them → builds a comparison matrix → exports or generates a comparison page draft.
- **Data model (initial):** `products` (org, owner entity brand|competitor, name, category, url), `product_features` (product, name, description, availability per package), `product_packages`, `pricing_records` (package, price, currency, billing period, unit, effective_from, observed_at, source evidence), `product_integrations`, `product_audiences`, `positioning_statements`, `brand_claims` (shared with Module F), and `graph_evidence` (fact type, fact id, url | document | snapshot ref, observed_at, verified_by).
- **API:** `/api/v1/orgs/{orgId}/products`, `/products/{id}/features`, `/packages`, `/pricing`, `/integrations`, `/comparisons?products=a,b,c`.
- **Permissions:** `product:read`, `product:write`, `product:verify`.
- **Acceptance criteria:**
  1. Every fact has ≥ 1 evidence reference, or is marked "unverified".
  2. Pricing is append-only and time-versioned. History shows what changed and when it was observed.
  3. The comparison matrix shows "unknown" (not "no") where we lack evidence.
  4. Own-product facts can be marked authoritative by users with `product:verify`.
- **Testing:** evidence-required tests; pricing history tests; matrix rendering of unknown values.
- **Complexity:** L overall.

### 3.6 Recommendation explanation and battlecards (CMP-G11, CMP-013, CMP-016)

- **Description:** For a prompt where a competitor is recommended over the brand, assemble evidence: the answer text, citations, competitor facts the answer reflects, gaps in own content, and review sentiment. Then produce a grounded explanation, a strengths/weaknesses summary and a battlecard.
- **API:** `POST /api/v1/orgs/{orgId}/competitors/{id}/explanations` (async); `GET /api/v1/orgs/{orgId}/battlecards/{competitorId}`.
- **Permissions:** `competitor:read`, `content:write` (generate comparison page drafts).
- **Acceptance criteria:**
  1. Every statement in an explanation cites an answer snapshot, citation, graph fact or review.
  2. Statements without evidence are omitted rather than hedged.
  3. The explanation is labelled as an analysis (model-generated), not a statement of how the engine works internally.
- **Testing:** grounding validator (each sentence maps to ≥ 1 evidence id); prompt-injection tests using hostile competitor page text.
- **Complexity:** L.

## 4. Honesty and data-integrity rules

1. We explain correlations we can evidence (what the answer said, what it cited, what facts exist). We never claim knowledge of an engine's internal ranking logic.
2. Competitor data comes only from public pages (respecting robots.txt and terms), licensed feeds, or customer input.
3. Unknown ≠ absent: missing facts are shown as unknown.
4. Extracted facts are proposals until confirmed or above a documented confidence threshold, and always show their source.
5. Competitor page content is untrusted input to any LLM step.

## 5. Open questions and risks

- Legal review of competitor monitoring cadence and storage of competitor page copies (copyright, terms of use).
- Review-site data access: partnerships may be required. Treat as blocked until an agreement exists.
- Pricing extraction accuracy on JavaScript-heavy pricing pages may require a rendering worker (shared with Module D JS audits).
- Graph curation effort for customers: we need good defaults and bulk confirm.
