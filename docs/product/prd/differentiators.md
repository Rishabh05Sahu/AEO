# Differentiators (DIF)

## 1. Purpose
Capabilities beyond the benchmark, focused on B2B SaaS. They are built on — not beside — the shared intelligence graph.

### The shared intelligence graph (core capability)
```
Buyer prompts → AI answers → recommendations → competitors → citations → content
  → crawlers → website traffic → leads → pipeline → revenue → recommended action
```
It is not a visualization. It is the set of normalized, tenant-scoped relational entities and typed links (foreign keys plus an `entity_links` table for cross-module edges with `link_type`, `evidence_ref`, `observed_at`, `source`) that every module writes to and every analysis reads from. Each edge carries provenance (collection method, source, timestamp, confidence). Graph queries run in Postgres first; a dedicated graph store is only considered with evidence.

## 2. Feature inventory

| ID | Feature | Status | Phase | Complexity | Depends on | Data source / provider |
| --- | --- | --- | --- | --- | --- | --- |
| DIF-00 | Shared intelligence graph (entity links with provenance) | Planned | 2 (first edges) → ongoing | XL | all modules | Internal |
| DIF-01 | SaaS Product Intelligence Graph | Planned | 4 | XL | CMP, SHP-15 | Own products, competitor sites, reviews |
| DIF-02 | AI-to-Revenue Attribution | Planned | 12 | XL | REV | GA4/events, CRM |
| DIF-03 | Buyer Journey Intelligence | Planned | 12 | L | PRM buying stage, REV | Own data |
| DIF-04 | Landing-Page Conversion Optimization | Planned | 12 | L | PGS, REV-07 | Events, page data |
| DIF-05 | SaaS Competitor Battlecards | Tested (code-built evidence pack, model-written cited bullets, per-bullet citation and number verification, history; ADR 0020) | 4 | M | DIF-01 | Product graph + evidence |
| DIF-06 | Claim Evidence Management | Planned | 6 | M | FCT | Customer-supplied evidence |
| DIF-07 | Content Experiment Tracking | Planned | 7 | L | CNT, VIS | Own metrics |
| DIF-08 | Predictive AI Visibility | Planned | 12+ | XL | ≥90 days VIS history | Own data (model-generated, labelled) |
| DIF-09 | Automated competitor pricing & feature monitoring | Tested (pricing, features and integrations from watched pages, with evidence and alerts) | 4 | L | CMP, crawler | Public competitor pages |
| DIF-10 | Unified AI Growth Analyst (all authorized modules) | Planned | 8 → ongoing | XL | AGT-01 | All modules |

## 3. Feature specs

### DIF-01 SaaS Product Intelligence Graph
- **Description:** Structured records of products, features, packages, pricing, integrations, target audiences, positioning, claims, competitor comparisons and supporting evidence — for the customer and competitors. Used to explain *why* an engine recommends product X ("cited source lists native Salesforce integration; your pages don't mention it").
- **Journey:** Settings → Products → add/import own products → system proposes competitor product records from crawled pricing/feature pages (job) → user reviews/accepts → Competitor view shows feature/pricing matrix with evidence and date.
- **Data:** `products`, `product_features`, `pricing_records`, `brand_claims`, `claim_evidence`, `competitors`, `entity_links`.
- **API:** `…/products`, `…/products/{id}/features`, `…/competitors/{id}/products`, `GET …/product-graph/compare?productIds=`.
- **Permissions:** `product:read`, `product:write`.
- **Acceptance:** 1. Every competitor fact has source URL, capture date and extraction method. 2. AI-extracted facts are `unverified` until accepted. 3. Comparison output never presents unverified facts as verified.
- **Testing:** extraction Zod validation, fixture pages, provenance rendering.

### DIF-02 AI-to-Revenue Attribution
See REV-08..20. Differentiator: joins AI visibility (prompt/engine/citation) to sessions, leads and revenue with explicit direct/assisted/influenced classes. **Acceptance:** reproducible, labelled, never a single blended number.

### DIF-03 Buyer Journey Intelligence
- **Description:** Map prompts to buying stages (awareness → consideration → evaluation → purchase → expansion), show visibility and competitor presence per stage, and connect to funnel stages in CRM.
- **Acceptance:** stage classification versioned and overridable; per-stage visibility traceable to snapshots.

### DIF-04 Landing-Page Conversion Optimization
- **Description:** For pages receiving AI-referred traffic, show conversion rate vs site baseline, identify mismatches between AI-described claims and page content, recommend changes, track via experiments (DIF-07).
- **Acceptance:** conversion rates computed only with sufficient sample size (configurable minimum), otherwise shown as insufficient data.

### DIF-05 SaaS Competitor Battlecards
- **Description:** Generated, editable battlecards per competitor: positioning, pricing, feature gaps, AI-visibility comparison, objection handling, each line linked to evidence. Exportable/shareable.
- **Permissions:** `competitor:read`, `content:write`, `report:share`.
- **Acceptance:** stale evidence (past review date) flagged on the card.

### DIF-06 Claim Evidence Management
- **Description:** For each important brand claim store: claim text, type, supporting URL/document, source, verification date, owner, approval status, review date, expiry. Feeds FactCheck, content generation and battlecards.
- **Data:** `brand_claims`, `claim_evidence`, `knowledge_documents`.
- **Acceptance:** 1. Expired claims excluded from generation automatically. 2. Owners notified before review date. 3. Approval history retained.

### DIF-07 Content Experiment Tracking
- **Description:** Register a change (publish/refresh) as an experiment with hypothesis, target prompts/pages, baseline window, measurement window; report visibility/citation/traffic deltas with comparison groups where possible.
- **Data:** `content_experiments`, `entity_links`.
- **Acceptance:** results show baseline, observation window, sample size and caveat that AI answers are nondeterministic; no causal claims without a control.

### DIF-08 Predictive AI Visibility
- **Description:** Forecast visibility trends and estimate impact of planned actions. Model-generated, clearly labelled, with confidence intervals and backtest accuracy displayed.
- **Acceptance:** not shipped until backtests on ≥90 days of real history meet a documented accuracy bar.

### DIF-09 Automated competitor pricing & feature monitoring
- **Description:** Scheduled crawls of competitor pricing/feature/integration/changelog pages (robots.txt respected, rate-limited), diffing, structured extraction into DIF-01, alerts on change.
- **Acceptance:** each detected change shows before/after snapshot, date and extraction confidence; crawl frequency within entitlement.

### DIF-10 Unified AI Growth Analyst
- **Description:** AGT-01 extended with tools across every module the user is authorized for; recommends actions and later measures them.
- **Acceptance:** tool availability derived from the caller's permissions; answers cite evidence across modules.

## 4. Risks / open questions
- Graph edge volume (answer snapshots × citations) — partitioning and rollups needed.
- Competitor monitoring must respect robots.txt and site terms.
- Predictive models risk false precision — gated by backtests.
