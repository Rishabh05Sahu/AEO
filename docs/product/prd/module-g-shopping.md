# Module G — Shopping Intelligence (SHP)

## 1. Purpose
Show how a customer's products (physical SKUs **or** SaaS plans/packages) appear in AI shopping and product-recommendation answers, and whether their attributes are described correctly.

- **Users:** e-commerce marketers, merchandisers, SaaS product marketers (plans/packages), agencies.
- **Graph connection:** `products` / `product_features` / `pricing_records` are shared with the SaaS Product Intelligence Graph (DIF-01). Shopping answers link products → answer snapshots → citations → merchants → traffic (REV).
- **Design rule:** one generic product model. A SKU and a SaaS plan are both `products` with typed attributes; there is no shopping-only product table.

## 2. Feature inventory

| ID | Feature | Status | Phase | Complexity | Depends on | Data source / provider |
| --- | --- | --- | --- | --- | --- | --- |
| SHP-01 | Product catalog ingestion (feed upload, CSV, connector) | Partial (Shopify catalog sync up to 5,000 products, ADR 0029; no feed or CSV upload) | 13 | L | PLT-brands, PLT-jobs, PLT-storage | Customer-supplied feeds; Shopify/Google Merchant Center APIs |
| SHP-02 | SKU tracking | Planned | 13 | M | SHP-01 | Customer catalog |
| SHP-03 | Product visibility in AI answers | Tested (rules `products-v2`; only unprompted, recognised mentions count; ADR 0031) | 13 | L | SHP-01, VIS monitoring | Answer-engine adapters (ADR 0009) |
| SHP-04 | AI shopping placement (position in shopping carousels/lists) | Partial (best position within collected answers; no shopping carousel data, no official API) | 13 | L | SHP-03 | Engines exposing shopping results; labelled by collection method |
| SHP-05 | Product attributes (structured, typed) | Planned | 13 | M | SHP-01 | Customer catalog, schema.org Product markup |
| SHP-06 | Product description accuracy | Partial (price accuracy against the catalog range; descriptions not checked) | 13 | L | SHP-05, FCT claim checks | Answer snapshots vs catalog/claims |
| SHP-07 | Product image visibility | Planned | 13 | M | SHP-03 | Engine responses that include images |
| SHP-08 | Product sentiment | Planned | 13 | M | SHP-03, VIS sentiment | AI classification (model-generated, labelled) |
| SHP-09 | Shopping prompt analysis | Partial (shopping prompts from chosen products, fixed templates) | 13 | M | PRM prompt library | Prompts tagged `shopping` intent |
| SHP-10 | Merchant comparison (who is recommended to buy from) | Planned | 13 | L | SHP-03, CMP | Answer citations / merchant links |
| SHP-11 | Product feed health | Tested (rules `catalog-health-v1`, with a fix per issue) | 13 | M | SHP-01 | Feed validation rules; Merchant Center diagnostics where connected |
| SHP-12 | Listing optimization recommendations | Partial (rule-based fix per listing issue; no AI-drafted rewrites) | 13 | L | SHP-05, SHP-06, CNT optimization | AI recommendations (labelled) |
| SHP-13 | Supported marketplace integrations | Partial (Shopify only; Google Merchant Center and others not built) | 13 | XL | INT framework | Shopify, Google Merchant Center, others after docs review |
| SHP-14 | Amazon product-page workflows (where permitted) | Planned | 13+ | L | SHP-13 | Amazon Selling Partner API — only with seller authorization and ToS review |
| SHP-15 | Generic product model covering SaaS plans/packages | Planned | 4 | M | DIF-01 | Customer input, competitor pricing pages |

## 3. Feature group specs

### 3.1 Catalog & product model (SHP-01, 02, 05, 15)
- **Description:** Ingest a catalog into `products` (type `sku` | `saas_plan` | `package` | `service`), with typed attributes, variants/SKUs, price records and images.
- **User:** merchandiser, product marketer.
- **Journey:** Settings → Products → *Import* (CSV/feed URL/connector) → field mapping → validation preview → import job → product list with errors per row.
- **Inputs:** feed file or connector credentials, field mapping, brand.
- **Outputs:** normalized products, import report (created/updated/rejected rows with reasons).
- **Data:** `products`, `product_features`, `pricing_records`, `sync_jobs`, `job_runs`; raw feed file in object storage.
- **API:** `POST /api/v1/orgs/{orgId}/products/imports`, `GET …/products`, `GET|PATCH …/products/{id}`, `GET …/products/imports/{jobId}`.
- **Dependencies:** PLT jobs, storage, brands.
- **Permissions:** `product:read`, `product:write`, `integration:manage` (connectors).
- **Acceptance criteria:**
  1. A 10,000-row CSV imports asynchronously; the request returns a job ID within 1 s.
  2. Re-importing the same file is idempotent (no duplicate SKUs; keyed by `brandId + externalId`).
  3. Invalid rows are reported with row number and reason; valid rows still import.
  4. A SaaS plan can be represented with price, billing period, limits and features without a schema change.
  5. Products are invisible to other organizations (tenant-isolation test).
- **Testing:** unit (mapping, validation), integration (import job, idempotency), tenant-isolation, fixture feeds.
- **External providers:** Shopify Admin API, Google Merchant Center (Content API / Merchant API). Consult current official docs; connectors only claimed working after verified with real credentials.
- **Complexity:** L.

### 3.2 Shopping visibility & placement (SHP-03, 04, 07, 08, 09, 10)
- **Description:** Run shopping-intent prompts through answer engines and record which products/merchants appear, in what position, with what images and sentiment.
- **User:** e-commerce marketer.
- **Journey:** Shopping → choose product set + prompt set → schedule monitoring → dashboard: product share of voice, placement, merchant comparison, evidence (answer snapshot).
- **Inputs:** products, prompts tagged shopping intent, engines, locales.
- **Outputs:** product mentions, placement position, merchant links, image presence, sentiment, trend over time.
- **Data:** `prompt_runs`, `answer_snapshots`, `brand_mentions` (extended with `product_id`), `citations`, `sentiment_results`.
- **API:** `GET /api/v1/orgs/{orgId}/shopping/visibility`, `GET …/shopping/merchants`, `GET …/shopping/products/{id}/history`.
- **Dependencies:** VIS monitoring pipeline, PRM prompts.
- **Permissions:** `visibility:read`, `prompt:write` (to schedule).
- **Acceptance criteria:**
  1. Each metric links to the answer snapshots it was computed from.
  2. Collection method (API vs licensed vs capture) is shown on every chart and filterable.
  3. Engines that do not return shopping results are shown as "not supported", not zero.
  4. Product matching tolerates name variants; ambiguous matches are flagged for review rather than counted.
- **Testing:** fixture-based normalization tests per engine, matching unit tests, metric calculation tests.
- **External providers:** only engines whose official API or licensed data exposes product results. No scraping that violates terms.
- **Complexity:** L.

### 3.3 Accuracy, feed health & optimization (SHP-06, 11, 12)
- **Description:** Compare AI descriptions with catalog truth; validate feeds; recommend listing improvements.
- **Journey:** Product detail → *Accuracy* tab lists mismatches (price, attribute, availability) with source citation → create FactCheck issue or content task.
- **Outputs:** accuracy issues, feed health score with rule breakdown, recommendations (labelled AI-generated).
- **Data:** `brand_claims`, `claim_evidence`, `products`, issue records shared with FCT.
- **API:** `GET …/products/{id}/accuracy`, `GET …/products/feed-health`, `POST …/products/{id}/recommendations`.
- **Permissions:** `product:read`, `factcheck:write`.
- **Acceptance criteria:** 1. A price mismatch beyond a configurable tolerance creates one issue (deduplicated per product/engine/claim). 2. Feed health rules are versioned and explain each failure. 3. Recommendations never auto-apply to a store.
- **Testing:** rule unit tests, comparison tests with fixtures, LLM output Zod validation.
- **Complexity:** L.

### 3.4 Marketplace integrations (SHP-13, 14)
- **Description:** Connectors for marketplaces/stores via the integration framework (API module L).
- **Acceptance criteria:** 1. Connection test, scope validation and health status per connector. 2. Read and write scopes requested separately. 3. Amazon workflows only after legal/ToS review and seller authorization; otherwise marked Blocked.
- **Permissions:** `integration:manage`, `product:publish` (write-back).
- **Complexity:** XL.

## 4. Risks / open questions
- Few answer engines expose shopping results via official APIs; coverage may be limited to licensed data. Must be labelled honestly.
- Product matching across languages/regions (variants, bundles).
- Amazon terms may restrict monitoring; feature may stay Blocked.
- Open: which licensed shopping-answer data sources are commercially viable?
