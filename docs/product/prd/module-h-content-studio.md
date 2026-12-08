# Module H — Content Studio (CNT)

## 1. Purpose
Turn intelligence (prompts, citations, gaps, competitor content) into published, answer-friendly content — research → plan → create → optimize → collaborate → publish — with approval controls and measurable outcomes.

- **Users:** content marketers, SEO/AEO specialists, editors, approvers, agencies.
- **Graph connection:** content documents link to prompts they target, pages they become, citations they earn, experiments (DIF-07) and revenue contribution (REV).

## 2. Feature inventory

| ID | Feature | Status | Phase | Complexity | Depends on | Data source / provider |
| --- | --- | --- | --- | --- | --- | --- |
| CNT-01 | Topic research | Planned | 7 | M | PRM topic clusters | Own data + AI (labelled) |
| CNT-02 | Prompt research | Planned | 7 | M | PRM | Prompt library, demand observations |
| CNT-03 | Competitor research | Planned | 7 | M | CMP | Competitor pages, citations |
| CNT-04 | Citation research | Planned | 7 | M | VIS citations | Citation domains/URLs |
| CNT-05 | Content-gap research | Planned | 7 | L | PGS inventory, PRM | Pages vs prompts vs competitor citations |
| CNT-06 | Opportunity discovery | Planned | 7 | M | AGT opportunity engine | Opportunities |
| CNT-07 | Content briefs | Partial (brief: type, prompts, questions, outline, audience, competitor; no AI-generated brief; ADR 0023) | 7 | M | CNT-01..05 | AI-assisted, user-edited |
| CNT-08 | Content calendars | Planned | 7 | M | CNT-07 | Internal |
| CNT-09 | Editorial planning | Planned | 7 | M | CNT-08 | Internal |
| CNT-10 | Content prioritization | Planned | 7 | M | PRM opportunity score | Internal scoring |
| CNT-11 | Page refresh recommendations | Planned | 7 | M | PGS freshness, citation decay | Own data |
| CNT-12 | Blog articles | Tested (evidence-grounded, cited blocks) | 7 | M | CNT-07, AI provider | LLM provider |
| CNT-13 | FAQs | Tested | 7 | S | CNT-12 | LLM provider |
| CNT-14 | Landing pages | Partial (landing type) | 7 | M | CNT-12 | LLM provider |
| CNT-15 | Product pages | Planned | 7 | M | DIF-01 product graph | LLM + product graph |
| CNT-16 | Comparison pages | Partial (comparison type from the battlecard evidence pack) | 7 | M | CMP, DIF-05 | Product graph + evidence |
| CNT-17 | Alternatives pages | Planned | 7 | M | CMP | Product graph |
| CNT-18 | Documentation | Planned | 7 | M | Knowledge base | Knowledge documents |
| CNT-19 | Case studies | Planned | 7 | M | Knowledge base | Customer-supplied |
| CNT-20 | Social posts | Planned | 7 | S | CNT-12 | LLM provider |
| CNT-21 | PR drafts | Planned | 7 | S | CNT-12 | LLM provider |
| CNT-22 | Supporting images and media | Planned | 7+ | L | PLT-storage | Image-generation provider (licensing review) |
| CNT-23 | Content scoring | Tested (rule-based content-score-v1) | 7 | L | CNT-24..33 | Own scoring model (versioned) |
| CNT-24 | Answer-friendly structure | Tested (rules) | 7 | M | — | Rules + AI |
| CNT-25 | Topic coverage | Tested (target-question coverage) | 7 | M | PRM clusters | Own data |
| CNT-26 | Heading optimization | Tested (rules) | 7 | S | — | Rules + AI |
| CNT-27 | Keyword and entity suggestions | Planned | 7 | M | PRM, PGS | Own data, GSC if connected |
| CNT-28 | Internal links | Partial (links to the brand domain counted) | 7 | M | PGS inventory | Page inventory |
| CNT-29 | External citations | Planned | 7 | M | VIS citations | Citation data |
| CNT-30 | FAQ suggestions | Partial (FAQ section check) | 7 | S | PRM related questions | Own data |
| CNT-31 | Schema recommendations | Planned | 7 | M | PGS structured data | schema.org |
| CNT-32 | Metadata | Partial (meta description) | 7 | S | — | Rules + AI |
| CNT-33 | Readability and factual checks | Partial (numbers not in evidence flagged) | 7 | L | FCT claims | Claim evidence |
| CNT-34 | Rich-text editor (Tiptap) | Partial (Markdown editor + safe preview; Tiptap later) | 7 | L | — | Tiptap |
| CNT-35 | AI writing assistant | Planned | 7 | M | AI provider abstraction | LLM provider |
| CNT-36 | Version history | Tested | 7 | M | — | `document_versions` |
| CNT-37 | Comments | Planned | 7 | M | COL comments | Internal |
| CNT-38 | Mentions | Planned | 7 | S | COL notifications | Internal |
| CNT-39 | Real-time collaboration (Yjs) | Planned | 10 | XL | CNT-34 | Yjs + websocket service |
| CNT-40 | Review and approval | Tested | 7 | M | approval_requests | Internal |
| CNT-41 | Document sharing | Planned | 7 | M | COL external links | Internal |
| CNT-42 | CMS connection | Partial (WordPress, and Shopify blog articles via ADR 0029; credentials encrypted) | 7 | L | INT framework | WordPress, Webflow, Shopify, Contentful |
| CNT-43 | Draft publishing | Tested (live WordPress 6.8) | 7 | M | CNT-42 | CMS APIs |
| CNT-44 | Scheduled publishing | Tested (WordPress future status) | 7 | M | CNT-43, PLT-jobs | Internal scheduler |
| CNT-45 | Publishing approval | Tested | 7 | M | CNT-40 | Internal |
| CNT-46 | Publishing history | Tested | 7 | S | `publishing_jobs` | Internal |
| CNT-47 | Rollback / revision support (where CMS permits) | Tested (republish an earlier version) | 7 | L | CNT-43 | CMS revision APIs |

## 3. Feature group specs

### 3.1 Research (CNT-01..06)
- **Description:** Research workspace assembling prompts, topics, competitor content and citations for a theme.
- **Journey:** Content Studio → *New research* → pick topic/prompt cluster → system shows demand (with provenance), current visibility, competitor pages cited, gaps → *Create brief*.
- **Inputs:** topic, brand, prompts, competitors, locale. **Outputs:** research report with evidence links.
- **Data:** `prompts`, `topic_clusters`, `demand_observations`, `citations`, `pages`, `competitors`.
- **API:** `POST /api/v1/orgs/{orgId}/content/research`, `GET …/content/research/{id}`.
- **Permissions:** `content:read`, `content:write`.
- **Acceptance:** 1. Every demand figure shows source, date and confidence. 2. Gaps reference concrete prompts with no brand page cited. 3. Research runs as a job; UI shows progress.
- **Testing:** gap calculation unit tests, fixtures, provenance rendering test.
- **Complexity:** L.

### 3.2 Planning (CNT-07..11)
- **Description:** Briefs (target prompts, audience, outline, required claims with evidence, internal links), calendar, prioritization, refresh queue.
- **Data:** `content_briefs`, `projects`/tasks (AGT), `pages`.
- **API:** `…/content/briefs` CRUD, `GET …/content/calendar?from&to`, `GET …/content/refresh-recommendations`.
- **Permissions:** `content:write`; `project:write` to convert to tasks.
- **Acceptance:** 1. Brief can be generated with AI and fully edited. 2. Calendar items have owner, due date, status. 3. Refresh recommendations cite the decay/freshness signal that triggered them.
- **Complexity:** M.

### 3.3 Creation (CNT-12..22)
- **Description:** Generate drafts by content type from a brief, using brand skills (COL Skills), product graph and claim evidence.
- **Journey:** Brief → *Generate draft* (job) → draft opens in editor with unverified claims highlighted.
- **Inputs:** brief, content type, skill(s), model choice within entitlement. **Outputs:** `content_documents` + version 1, token/cost usage record.
- **Data:** `content_documents`, `document_versions`, `usage_events`, `brand_claims`.
- **API:** `POST …/content/documents/{id}/generate` (returns job), `GET …/jobs/{jobId}`.
- **Permissions:** `content:write`; usage limited by entitlement.
- **Acceptance:** 1. Generation is asynchronous, metered per org, and stops at the org's token budget. 2. Claims not backed by approved evidence are flagged, never silently asserted. 3. Source content (web pages, uploads) is treated as untrusted data in prompts. 4. Comparison pages only use competitor facts with stored evidence and date.
- **Testing:** prompt-construction unit tests, Zod validation of structured outputs, prompt-injection fixtures, quota tests.
- **External providers:** LLM providers through `packages/ai`; image generation subject to licensing review.
- **Complexity:** L.

### 3.4 Optimization (CNT-23..33)
- **Description:** Versioned scoring model with explainable sub-scores (structure, coverage, headings, entities, links, citations, FAQ, schema, metadata, readability, factual support).
- **Outputs:** score 0–100 with sub-scores and actionable suggestions; each suggestion can be applied in-editor.
- **API:** `POST …/content/documents/{id}/score`.
- **Acceptance:** 1. Score is deterministic for the same input and scoring version. 2. Score version stored with result. 3. We do not claim the score predicts AI citation until validated by experiments (DIF-07).
- **Testing:** unit tests per sub-score, golden-file tests.
- **Complexity:** L.

### 3.5 Editing & collaboration (CNT-34..41)
- **Description:** Tiptap editor, AI assistant (rewrite/expand/summarize on selection), versions, comments, mentions, approvals, sharing.
- **Data:** `document_versions`, comments, notifications, `approval_requests`, share links.
- **Permissions:** `content:read`, `content:write`, `content:approve`, `content:share`.
- **Acceptance:** 1. Every save creates a version; any version can be restored. 2. Approval requests record approver, decision, timestamp, comment. 3. External share links are revocable, expiring, read-only.
- **Complexity:** L (XL with Yjs real-time, deferred to Phase 10).

### 3.6 Publishing (CNT-42..47)
- **Description:** Publish via authorized CMS integration: draft → preview → approval (if configured) → publish → record result → rollback where supported.
- **Data:** `integrations`, `integration_credentials` (encrypted), `publishing_jobs`.
- **API:** `POST …/content/documents/{id}/publish` (idempotency key required), `GET …/publishing-jobs`, `POST …/publishing-jobs/{id}/rollback`.
- **Permissions:** `content:publish` (separate from `content:write`), `integration:manage`.
- **Acceptance:** 1. Publish job is **not** automatically retried after an ambiguous failure; status `needs_attention`. 2. Duplicate publish requests with the same idempotency key produce one CMS post. 3. When approval policy is on, publishing without an approved request is rejected server-side. 4. Rollback is only offered for CMSs whose API supports revisions.
- **Testing:** adapter contract tests with recorded fixtures, idempotency tests, approval-bypass security test.
- **External providers:** WordPress REST API, Webflow Data API, Shopify Admin API, Contentful Management API — consult current official docs; mark each connector working only after live verification.
- **Complexity:** L.

## 4. Risks / open questions
- AI-generated content quality and factual accuracy; mitigated by evidence linking and approvals.
- CMS API differences (rich text formats, revisions).
- Real-time collaboration needs a websocket service — separate deployable, deferred.
- Open: which editor content format is canonical (Tiptap JSON) vs CMS output (HTML/Markdown)?
