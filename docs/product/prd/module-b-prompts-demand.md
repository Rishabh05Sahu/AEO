# Module B — Prompt and Demand Intelligence (PRM)

_Last updated: 2026-11-29 · Owner: Product · Status: all features Planned_

## 1. Purpose

Discover, organise and prioritise the questions potential customers ask AI systems, and estimate demand **honestly**, with explicit provenance.

**Primary users:** SEO/AEO specialists and content strategists (what to track and write about), product marketers (buyer questions by stage and persona), agency strategists.

**Place in the shared intelligence graph:** Module B owns the **buyer prompt** node — the entry point of
`prompts → answers (A) → recommendations / competitors (C) → citations → content (E/H) → … → revenue (K)`.
Prompt priority feeds the Opportunity Engine (Module I). Prompt-to-revenue contribution comes from Module K.

## 2. Feature inventory

| ID | Feature | Status | Phase | Complexity | Depends on | Data source / provider |
| --- | --- | --- | --- | --- | --- | --- |
| PRM-001 | Prompt discovery | Tested (LLM suggestions with human review; GSC and PAA sources pending) | 3 | L | brands, competitors, PRM-008 | LLM generation (model-estimate), GSC queries (customer-supplied), public PAA/related data (licensed/public) |
| PRM-002 | Prompt creation and tracking | Tested | 2 | S | brands | User input |
| PRM-003 | Prompt libraries | Planned | 3 | M | PRM-002 | Curated templates (platform) + org libraries |
| PRM-004 | Prompt volume and demand estimates | Planned | 3 | L | PRM-019, data licences | Licensed keyword/demand data, GSC, model-estimates (labelled) |
| PRM-005 | Search intent classification | Planned | 3 | M | PRM-002 | LLM classification (model-estimate) |
| PRM-006 | Commercial intent classification | Planned | 3 | S | PRM-005 | LLM classification |
| PRM-007 | Buying-stage classification | Planned | 3 | S | PRM-005 | LLM classification |
| PRM-008 | Topic clusters | Tested (Gemini embeddings, deterministic average-linkage grouping; rename, merge, split and move kept through regrouping; ADR 0014) | 3 | M | embeddings | Embeddings + clustering |
| PRM-009 | Keyword hierarchies | Planned | 3 | M | PRM-008 | Licensed keyword data + user edits |
| PRM-010 | Query fanouts | Planned | 3 | L | VIS-ENG-ARCH | Provider-exposed sub-queries where available; otherwise model-estimate (labelled) |
| PRM-011 | Related questions | Planned | 3 | M | PRM-001 | Public/licensed SERP data, model-generated |
| PRM-012 | Follow-up query analysis | Planned | 4 | M | VIS-ENG-ARCH multi-turn | Multi-turn API runs (measured) |
| PRM-013 | Persona-based prompts | Planned | 3 | M | personas entity | User-defined personas |
| PRM-014 | Geographic prompt analysis | Planned | 3 | M | locale support | Prompt run parameters |
| PRM-015 | Language-specific prompts | Planned | 3 | M | locale support | User input / translation (labelled) |
| PRM-016 | Prompt trend analysis | Planned | 4 | M | PRM-004 history | Time series of demand observations |
| PRM-017 | Emerging topics | Planned | 4 | L | PRM-008, PRM-016 | Derived |
| PRM-018 | Competitor prompt overlap | Planned | 4 | M | VIS-005 | Derived |
| PRM-019 | Prompt opportunity scoring | Planned | 3 | M | PRM-004/005/007, VIS-020 | Derived (documented formula) |
| PRM-020 | Prompt prioritization | Planned | 3 | S | PRM-019 | Derived + user override |
| PRM-021 | Research reports | Planned | 4 | L | PRM-001..019 | Derived; LLM summarization |
| PRM-022 | Prompt recommendations | Planned | 3 | M | PRM-001, PRM-019 | Derived |
| PRM-023 | Demand data provenance labelling (source, collection date, confidence) | Planned | 3 | S | demand_observations | All sources |

## 3. Feature group specs

### 3.1 Prompt management (PRM-002, 003, 013, 014, 015)

- **Description:** Create, edit, group, tag and activate prompts for monitoring. Variants by persona, country and language.
- **User:** Marketer, AEO specialist.
- **Journey:** Brand setup → "Add prompts" (manual, CSV, library, or discovery suggestions) → assign a prompt group, persona and locales → activate tracking → the prompt appears in visibility dashboards after its first run.
- **Inputs:** text (≤ 2,000 chars), group, tags, persona, locales, engines, cadence.
- **Outputs:** `prompts`, `prompt_groups`, persona and locale variants.
- **Data:** `prompts`, `prompt_groups`, `personas`, `usage_events`.
- **API:** `GET|POST /api/v1/orgs/{orgId}/prompts`; `PATCH|DELETE /api/v1/orgs/{orgId}/prompts/{id}`; `POST /api/v1/orgs/{orgId}/prompts/import`; `/prompt-groups`; `/personas`; `/prompt-libraries`.
- **Dependencies:** brands, entitlements (tracked-prompt limit).
- **Permissions:** `prompt:read`, `prompt:write`.
- **Acceptance criteria:**
  1. Duplicate prompt text (normalized for case and whitespace) within a brand is rejected with a clear error.
  2. The active prompt count is enforced against the org entitlement at activation time.
  3. CSV import validates every row and reports per-row errors without partial silent failure.
  4. Deleting a prompt archives it and keeps history. Hard deletion follows retention rules.
  5. Library templates insert brand/competitor/category placeholders correctly.
- **Testing:** Zod schema tests; import tests with malformed CSV; entitlement limit tests; tenant isolation.
- **External requirements:** none.
- **Complexity:** S–M.

### 3.2 Prompt discovery and recommendations (PRM-001, 011, 022)

- **Description:** Suggest prompts buyers are likely to ask, from brand/product/competitor context and customer data.
- **Journey:** User clicks "Discover prompts" → a job runs → suggestions appear with source, rationale and estimated intent → user accepts or rejects (feedback is stored).
- **Inputs:** brand profile, products, competitors, categories, GSC queries (if connected), existing prompts.
- **Outputs:** suggestion records with `source` (model_generated, gsc, licensed_serp, public_paa), rationale and confidence.
- **API:** `POST /api/v1/orgs/{orgId}/prompts/discover` (async job); `GET /api/v1/orgs/{orgId}/prompts/suggestions`.
- **Permissions:** `prompt:write`.
- **Acceptance criteria:**
  1. Model-generated suggestions are labelled "AI-suggested" and never shown with a volume unless volume comes from a real source.
  2. Accepted and rejected suggestions are not re-suggested.
  3. The job is metered and bounded (max suggestions per run, token cap).
- **Testing:** prompt-injection tests (brand descriptions containing instructions); structured output validation.
- **External requirements:** LLM provider; optional GSC (Module K); optional licensed SERP data.
- **Complexity:** L.

### 3.3 Classification (PRM-005, 006, 007)

- **Description:** Label each prompt with search intent (informational, navigational, commercial, transactional), commercial intent score and buying stage (awareness, consideration, decision, retention).
- **Outputs:** classification fields with model, version, confidence. User overrides are stored separately and win.
- **API:** `POST /api/v1/orgs/{orgId}/prompts/classify` (batch job); classification exposed on prompt resources.
- **Permissions:** `prompt:write` (override), `prompt:read`.
- **Acceptance criteria:**
  1. Classifications validated with Zod; invalid model output is retried once, then marked "unclassified".
  2. User overrides survive reclassification.
  3. Labelled evaluation set ≥ 85 % accuracy before GA.
- **Complexity:** M.

### 3.4 Topics, hierarchies and fanouts (PRM-008, 009, 010, 012)

- **Description:** Cluster prompts into topics; maintain keyword → topic → prompt hierarchies; record the sub-queries engines issue (fanouts) and follow-up questions.
- **Data:** `topic_clusters`, `query_fanouts` (parent prompt run, sub-query, source: `provider_reported` | `model_estimate`), embeddings (`document_chunks`-style vector store, pgvector).
- **API:** `/api/v1/orgs/{orgId}/topics`; `/api/v1/orgs/{orgId}/prompts/{id}/fanouts`.
- **Permissions:** `prompt:read`, `prompt:write`.
- **Acceptance criteria:**
  1. A fanout is recorded as `provider_reported` only when the provider response explicitly exposes it. Anything else is `model_estimate` and labelled.
  2. Clusters are reproducible for the same embedding model and parameters (stored with run metadata).
  3. Users can rename, merge and split clusters. Edits persist through re-clustering.
  4. Follow-up analysis uses real multi-turn runs and stores each turn as its own snapshot.
- **Testing:** clustering determinism test with a fixed seed; fanout provenance tests with fixtures.
- **External requirements:** embedding model; providers exposing search queries.
- **Complexity:** L.

### 3.5 Demand estimates and trends (PRM-004, 016, 017, 023)

- **Description:** Attach demand signals to prompts and topics with explicit provenance, and track how they change.
- **Data:** `demand_observations` (subject prompt/topic/keyword, metric, value, unit, period, source_type: `measured` | `licensed` | `customer_supplied` | `public` | `model_estimate`, source_name, collected_at, confidence, methodology_ref).
- **API:** `GET /api/v1/orgs/{orgId}/demand?subject=...`; `GET /api/v1/orgs/{orgId}/topics/emerging`.
- **Permissions:** `prompt:read`.
- **Acceptance criteria:**
  1. Every demand number displayed shows source type, source name, collection date and confidence (tooltip or column).
  2. The UI never says "AI conversation volume" unless the source is licensed conversation data we legally hold.
  3. Model estimates are visually distinct (badge, hatched bars) and excluded from "measured" aggregates.
  4. "Emerging" requires ≥ 3 periods of data and documents its growth threshold.
- **Testing:** provenance-required validation (insert without source_type fails); trend calculation unit tests.
- **External requirements:** licensed keyword/demand data provider (contract TBD); GSC.
- **Complexity:** L.

### 3.6 Opportunity scoring, prioritization, overlap and reports (PRM-018 to PRM-021)

- **Description:** Rank prompts by opportunity and produce research reports.
- **Default score (documented, configurable weights):** `opportunity = demand_signal × commercial_intent × (1 − current_visibility) × competitor_presence_factor`, with each input normalized to 0–1. Missing inputs are excluded and the score shows "partial".
- **API:** `GET /api/v1/orgs/{orgId}/prompts?sort=opportunity`; `GET /api/v1/orgs/{orgId}/prompts/overlap?competitorId`; `POST /api/v1/orgs/{orgId}/research-reports` (async).
- **Permissions:** `prompt:read`, `report:write`.
- **Acceptance criteria:**
  1. Score breakdown is visible per prompt (each factor and its source).
  2. Overlap lists prompts where both brand and competitor appear, only one appears, or neither appears.
  3. Reports cite the prompts, answers and demand observations used. No unsupported statistics.
- **Testing:** score unit tests including missing factors; report grounding tests (every number traceable).
- **Complexity:** M (scoring), L (reports).

## 4. Honesty and data-integrity rules

1. **Never invent search or conversation volume.** No volume is displayed without a `demand_observations` row whose `source_type` is set.
2. Provenance classes are always explicit: measured, licensed, customer-supplied, public, model-estimate. Each value shows its collection date and confidence where relevant.
3. We do not claim proprietary AI conversation data unless we have a lawful licence to it. Such a licence would be recorded as a data source with its contract reference.
4. Fanouts are "provider-reported" only when the provider exposes them.
5. External text (GSC queries, competitor pages, brand descriptions) used in prompts to an LLM is treated as untrusted data and delimited. It cannot change system instructions.

## 5. Open questions and risks

- Choice of licensed demand-data vendor (keyword volumes vs AI-prompt panels), plus licence terms for redistribution in reports.
- How to present "demand" for prompts with no keyword equivalent. Proposal: show "no measured demand" plus optional model estimate.
- Multi-language classification quality needs per-language evaluation sets.
- Discovery cost per run must be bounded by entitlements.
