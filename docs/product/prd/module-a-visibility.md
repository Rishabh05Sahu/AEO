# Module A — AI Visibility Intelligence (VIS)

_Last updated: 2026-11-29 · Owner: Product · Status: all features Planned_

## 1. Purpose

Measure how a brand — and its competitors — appear in AI-generated answers across answer engines, with traceable evidence for every metric.

**Primary users:** Head of Marketing / Growth (trend and share-of-voice reporting), SEO/AEO specialists (prompt-level diagnosis), content leads (citation sources to target), agency account managers (multi-client reporting).

**Place in the shared intelligence graph:**
`prompts (Module B) → prompt_runs → answer_snapshots → brand_mentions / citations / sentiment_results → pages (Module E) → crawler_events (Module D) → traffic & revenue (Module K) → opportunities (Module I)`.
Module A owns the **answer → mention → citation** segment. Every downstream metric must link back to the `answer_snapshot` that produced it.

## 2. Feature inventory

Complexity: S ≤ 3 days, M ≤ 2 weeks, L ≤ 1 month, XL > 1 month (single engineer, indicative).

| ID | Feature | Status | Phase | Complexity | Depends on | Data source / provider |
| --- | --- | --- | --- | --- | --- | --- |
| VIS-001 | Brand mention tracking | Tested | 2 | M | PRM-002, VIS-ENG-ARCH | Answer-engine adapters (measured) |
| VIS-002 | Brand ranking and position tracking | Tested | 2 | M | VIS-001 | Derived from answer snapshots |
| VIS-003 | AI share of voice | Tested | 2 | S | VIS-001, VIS-005 | Derived |
| VIS-004 | Direct and indirect brand mentions | Planned | 3 | L | VIS-001, brand aliases/products | Derived; LLM classification (model-estimate) |
| VIS-005 | Competitor mention tracking | Tested | 2 | S | VIS-001, competitors | Derived |
| VIS-006 | Brand sentiment | Tested (per company per answer, model-estimated, cites numbered answer segments; ADR 0013. Evaluation set pending) | 3 | M | VIS-001 | LLM classification (model-estimate) |
| VIS-007 | Topic and theme analysis | Planned | 3 | M | VIS-001, PRM-008 | LLM classification + clustering |
| VIS-008 | AI response history | Tested | 2 | S | prompt_runs | Stored snapshots |
| VIS-009 | Citation extraction | Tested | 2 | M | VIS-ENG-ARCH | Provider citation fields + URL parsing |
| VIS-010 | Citation frequency | Tested | 2 | S | VIS-009 | Derived |
| VIS-011 | Citation domains | Tested | 2 | S | VIS-009 | Derived (registrable domain) |
| VIS-012 | Citation URL tracking | Tested | 2 | S | VIS-009 | Derived (normalized URL) |
| VIS-013 | Source analysis | Planned | 3 | M | VIS-011, PGS-004 | Derived + source classification |
| VIS-014 | Citation changes and decay | Planned | 3 | M | VIS-012, history ≥ 2 periods | Derived |
| VIS-015 | Historical visibility trends | Tested | 2 | M | VIS-003 | Daily rollups |
| VIS-016 | Daily, weekly and monthly reporting | Planned | 3 | M | VIS-015, reporting jobs | Derived |
| VIS-017 | Comparison between answer engines | Tested | 3 | S | ≥ 2 adapters live | Derived |
| VIS-018 | Geographic and language filters | Planned | 3 | M | locale on prompt runs | Prompt run parameters |
| VIS-019 | Persona-based analysis | Planned | 3 | M | PRM-013 | Prompt run parameters |
| VIS-020 | Prompt-level visibility | Tested | 2 | S | VIS-001 | Derived |
| VIS-021 | Competitor share of voice | Tested | 2 | S | VIS-003, VIS-005 | Derived |
| VIS-022 | Visibility alerts | Tested (in-app: brand lost / gained / position decline; email pending) | 3 | M | VIS-015, notifications | Derived |
| VIS-023 | Saved filters and views | Planned | 3 | S | filter model | User configuration |
| VIS-024 | Custom dashboards | Planned | 7 | L | VIS-023, widget library | User configuration |
| VIS-025 | Answer change detection | Tested (structured changes: brand presence/position, competitors, sources) | 3 | M | VIS-008 | Derived (diffing) |
| VIS-026 | Historical comparison of AI-generated answers | Planned | 3 | M | VIS-025 | Stored snapshots |
| VIS-ENG-ARCH | Provider-adapter architecture with documented capabilities and collection methods | Tested | 2 | M | jobs foundation | ADR 0009 |
| VIS-ENG-01 | ChatGPT adapter | Blocked (adapter built and tested on fixtures; live calls need OpenAI API credits) | 2–3 | M | VIS-ENG-ARCH | OpenAI API (`api_model` / `api_search_grounded`) |
| VIS-ENG-02 | Perplexity adapter | Planned | 2 | M | VIS-ENG-ARCH | Perplexity API (`api_search_grounded`, returns citations) |
| VIS-ENG-03 | Gemini adapter | Tested (live; model knowledge only, search grounding excluded by Google terms, ADR 0012) | 3 | M | VIS-ENG-ARCH | Gemini API with Google Search grounding |
| VIS-ENG-04 | Claude adapter | Planned | 3 | M | VIS-ENG-ARCH | Anthropic API (+ web search tool) |
| VIS-ENG-05 | Google AI Overviews adapter | Planned | 4+ | L | VIS-ENG-ARCH, licensed source | Licensed SERP data provider (`licensed_panel`) |
| VIS-ENG-06 | Google AI Mode adapter | Planned | 4+ | L | VIS-ENG-ARCH, licensed source | Licensed SERP data provider |
| VIS-ENG-07 | Microsoft Copilot adapter | Planned | 4+ | L | VIS-ENG-ARCH | Licensed provider or permitted capture; TBD |
| VIS-ENG-08 | DeepSeek adapter | Planned | 3 | S | VIS-ENG-ARCH | DeepSeek API (`api_model`) |
| VIS-ENG-09 | Grok adapter | Planned | 3 | S | VIS-ENG-ARCH | xAI API (search-enabled where offered) |
| VIS-ENG-10 | Other future providers | Planned | ongoing | M each | VIS-ENG-ARCH | Per-provider review |

The Phase 2 vertical slice runs on **one** supported provider (recommended: Perplexity or OpenAI with web search, chosen by the citation data each exposes). All other adapters ship with fixture-based tests before live credentials exist.

## 3. Feature group specs

### 3.1 Answer collection and provider adapters (VIS-ENG-*, VIS-008)

- **Description:** Execute tracked prompts against answer engines on a schedule. Store the raw response and its provenance, then normalize it.
- **User:** System (scheduled); marketers trigger ad-hoc runs.
- **Journey:** User enables an engine for a brand → selects prompts, locales and cadence → scheduler enqueues `prompt-run` jobs → worker calls the adapter → raw payload goes to object storage → snapshot row is written → extraction jobs follow.
- **Inputs:** prompt text, engine, model, locale (country, language), persona context, cadence.
- **Outputs:** `answer_snapshots` (answer text, collection method, provider, model, locale, collected_at, raw_payload_ref, cost).
- **Data:** `prompt_runs`, `answer_snapshots`, `job_runs`, `usage_events`.
- **API:** `GET /api/v1/orgs/{orgId}/engines` (capabilities); `POST /api/v1/orgs/{orgId}/prompts/{promptId}/runs`; `GET /api/v1/orgs/{orgId}/prompt-runs/{runId}`; `GET /api/v1/orgs/{orgId}/answers/{snapshotId}`.
- **Dependencies:** jobs foundation, storage abstraction, usage metering, PRM-002.
- **Permissions:** `visibility:read`, `monitoring:run`, `engine:configure`.
- **Acceptance criteria:**
  1. Each adapter exposes `getCapabilities()` listing collection method, supported locales, citation support and rate limits.
  2. Every snapshot stores a non-null `collection_method` from the ADR 0009 enum.
  3. A run repeated with the same idempotency key (prompt, engine, locale, period) creates no duplicate snapshot.
  4. Provider errors are classified (auth, rate-limit, transient, permanent). Only transient errors retry, up to the job's max attempts.
  5. Every run records token and cost usage against the organization.
  6. Fixture-collected snapshots never appear in production metrics unless the org is flagged DEMO.
- **Testing:** adapter normalization unit tests against recorded fixtures; job idempotency integration test; tenant-isolation test on snapshots.
- **External requirements:** provider API keys (org-level or platform-level), current official API docs per provider, ToS review per provider.
- **Complexity:** M per API adapter; L for SERP-based engines.

### 3.2 Mention and ranking tracking (VIS-001, 002, 004, 005, 020)

- **Description:** Detect brand and competitor mentions in each answer, their order of appearance, and whether they are recommended.
- **User:** Marketer, SEO/AEO specialist.
- **Journey:** User opens AI Visibility → filters by engine, prompt group and date → sees mention rate and average position → drills into a prompt → reads the exact answer with mentions highlighted.
- **Inputs:** answer snapshot; brand name, aliases, product names, domains; competitor equivalents.
- **Outputs:** `brand_mentions` (entity, entity type, position, char offsets, mention_type direct/indirect, is_recommended, detection_method, confidence).
- **Data:** `brand_mentions`, `brands`, `competitors`, `products`.
- **API:** `GET /api/v1/orgs/{orgId}/visibility/mentions?brandId&engine&from&to`; `GET /api/v1/orgs/{orgId}/visibility/prompts/{promptId}`.
- **Dependencies:** 3.1; brand alias management.
- **Permissions:** `visibility:read`.
- **Acceptance criteria:**
  1. Direct mentions are detected by deterministic alias/domain matching with stored character offsets.
  2. Indirect mentions (e.g. "the tool built by X") are flagged `indirect`, carry `detection_method=llm` and a confidence score, and are shown separately.
  3. Position equals the 1-based ordinal of first appearance among tracked entities in that answer.
  4. Every mention links to its snapshot. The UI highlights the offsets in the original text.
  5. Changing aliases offers re-processing of history through a background job and never silently rewrites it.
- **Testing:** matcher unit tests (case, punctuation, Unicode, overlapping aliases, URLs); fixture answers with expected mentions.
- **External requirements:** an LLM provider for indirect-mention classification (metered).
- **Complexity:** M.

### 3.3 Share of voice and trends (VIS-003, 015, 017, 021)

- **Description:** Compute brand and competitor share of voice and trend them over time, per engine and segment.
- **Formula (default, documented in the UI):** SOV(entity) = mentions of the entity ÷ mentions of all tracked entities, over the same answer set. Mention rate = answers mentioning the entity ÷ total answers. Both are shown with the sample size (n answers).
- **Inputs:** mentions, filters.
- **Outputs:** daily rollups (`visibility_daily` aggregate keyed by org, brand, engine, locale, prompt_group, date).
- **API:** `GET /api/v1/orgs/{orgId}/visibility/summary`; `GET /api/v1/orgs/{orgId}/visibility/trend?granularity=day|week|month`.
- **Permissions:** `visibility:read`.
- **Acceptance criteria:**
  1. Metric values are reproducible from raw mentions with a documented query (rollup equals recompute).
  2. Periods with no collected answers display "no data", never zero.
  3. Engine comparison shows only engines with data in the period and their collection method.
  4. Every metric tile links to the underlying answers.
- **Testing:** metric calculation unit tests with hand-computed fixtures; rollup vs recompute integration test.
- **Complexity:** M.

### 3.4 Citations and sources (VIS-009 to VIS-014)

- **Description:** Extract the URLs an answer cites, normalize them, and analyse which domains and pages influence answers.
- **Inputs:** provider citation fields (preferred) and inline URLs in answer text.
- **Outputs:** `citations` (snapshot, url, normalized_url, domain, position, source_type, is_own_domain, is_competitor_domain, extraction_method).
- **Data:** `citations`, `pages` (matched when own domain), `websites`.
- **API:** `GET /api/v1/orgs/{orgId}/citations?domain&url&engine`; `GET /api/v1/orgs/{orgId}/citations/domains`; `GET /api/v1/orgs/{orgId}/citations/decay`.
- **Permissions:** `visibility:read`.
- **Acceptance criteria:**
  1. URL normalization strips tracking parameters (`utm_*`, `gclid` …) and fragments and lowercases the host. Tested.
  2. Citations record whether they came from structured provider fields or text parsing.
  3. Source type (own, competitor, publisher, review site, forum, documentation, other) is labelled and editable by the user.
  4. Decay compares citation presence across consecutive periods and lists lost or gained URLs with the evidencing snapshots.
- **Testing:** normalization unit tests; decay calculation with multi-period fixtures.
- **Complexity:** M.

### 3.5 Sentiment, topics and personas (VIS-006, 007, 018, 019)

- **Description:** Classify the tone toward the brand in each answer, group answers by topic, and segment by geography, language and persona.
- **Outputs:** `sentiment_results` (snapshot, entity, label, score, rationale excerpt, model, prompt version); topic assignments via `topic_clusters`.
- **API:** `GET /api/v1/orgs/{orgId}/visibility/sentiment`; filter params `country`, `language`, `personaId`, `topicId` on all visibility endpoints.
- **Permissions:** `visibility:read`.
- **Acceptance criteria:**
  1. Sentiment is always labelled "model-estimated" with the model and classifier version.
  2. Each sentiment result cites the answer excerpt it was based on.
  3. Filters apply consistently across summary, trend, mentions and citations endpoints.
- **Testing:** structured-output validation (Zod); classifier evaluation set with ≥ 90 % agreement before release.
- **Complexity:** M.

### 3.6 Answer change detection and history (VIS-008, 025, 026)

- **Description:** Show every collected answer for a prompt over time and highlight what changed: mentions added or dropped, citations changed, position moved.
- **API:** `GET /api/v1/orgs/{orgId}/prompts/{promptId}/answers`; `GET /api/v1/orgs/{orgId}/answers/compare?a={id}&b={id}`.
- **Permissions:** `visibility:read`.
- **Acceptance criteria:**
  1. Side-by-side diff of two snapshots, showing text diff plus structured diff of mentions and citations.
  2. A "material change" event fires only when tracked entities or citations change, not on wording alone.
  3. History respects the org's retention policy and shows when older data was purged.
- **Testing:** diff unit tests; material-change rule tests.
- **Complexity:** M.

### 3.7 Reporting, alerts, saved views and dashboards (VIS-016, 022, 023, 024)

- **Description:** Scheduled reports, threshold and change alerts, saved filter sets and user-composed dashboards.
- **Data:** `notifications`, saved views (`saved_views`), dashboards (`dashboards`, `dashboard_widgets`), report schedules.
- **API:** `/api/v1/orgs/{orgId}/views`, `/alerts`, `/reports`, `/dashboards` (CRUD).
- **Permissions:** `visibility:read`, `alert:write`, `report:write`, `dashboard:write`.
- **Acceptance criteria:**
  1. An alert fires once per condition per period (deduplicated) and links to evidence.
  2. Reports render only measured data and state the collection methods included.
  3. Saved views are private or shared at org level according to the owner's choice.
  4. Dashboard widgets reuse the same metric endpoints as the main pages (no duplicate metric logic).
- **Testing:** alert dedup tests; report snapshot tests; permission tests for shared views.
- **Complexity:** M (reports, alerts, views); L (dashboards).

## 4. Honesty and data-integrity rules

1. **API answers ≠ consumer answers.** Every snapshot carries its ADR 0009 collection method (`api_model`, `api_search_grounded`, `licensed_panel`, `customer_supplied`, `browser_capture`, `fixture`). The UI labels it and allows filtering. Marketing copy never claims "what ChatGPT users see" from API data.
2. `browser_capture` is used only where the provider's terms permit it. No CAPTCHA bypass, no evasion of access controls, no credential sharing.
3. Model-derived judgments (indirect mentions, sentiment, topics) are labelled model-estimated with model and version.
4. Every metric shows its sample size and links to source answers. Small samples (n < 10) are flagged.
5. Fixture/demo data is stored only in orgs flagged DEMO and visually marked.

## 5. Open questions and risks

- **Provider variance:** answers are non-deterministic. Decide the number of samples per prompt per period (cost vs stability). Proposal: 1 by default, configurable up to 5.
- **SERP engines (AI Overviews, AI Mode, Copilot)** need a licensed data provider. Vendor evaluation and contract are pending.
- **Cost:** runs × engines × locales grows quickly. Entitlements must cap runs per org (Module L/billing).
- **ToS changes** by providers may disable an adapter. The adapter health check and capability flags must let us turn one off without code changes.
- **Indirect-mention accuracy** needs an evaluation dataset before GA.
