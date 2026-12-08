# Module F — FactCheck, Brand Reputation and Claim Evidence Management (FCT)

_Last updated: 2026-11-29 · Owner: Product · Status: all features Planned_

## 1. Purpose

Find where AI answers describe the brand incorrectly, trace each error to the sources that likely caused it, prioritize fixes and track them to resolution. Maintain an approved, evidence-backed register of the brand's own claims.

**Primary users:** product marketing (accuracy of positioning, pricing and features), brand/communications (reputation, publishers), legal/compliance reviewers (claim approval), content teams (corrections).

**Place in the shared intelligence graph:** Module F sits on **answers (A) ↔ product graph (C) ↔ knowledge base**. It compares answer statements with approved brand claims and graph facts, links discrepancies to citations (A) and pages (E), and produces correction tasks for Content Studio (H) and Projects (I).

## 2. Feature inventory

### 2.1 FactCheck and reputation

| ID | Feature | Status | Phase | Complexity | Depends on | Data source / provider |
| --- | --- | --- | --- | --- | --- | --- |
| FCT-001 | Incorrect brand descriptions | Partial (claims vs answers, all types; non-numeric verdicts model-judged with verified attribution; ADR 0022) | 6 | L | FCT-CE01, VIS-001 | Answer snapshots vs approved claims (LLM comparison, labelled) |
| FCT-002 | Incorrect pricing claims | Tested (different price or price kind required) | 6 | M | CMP-G04, FCT-001 engine | vs pricing records |
| FCT-003 | Incorrect product features | Partial (feature claims, model-judged) | 6 | M | CMP-G02 | vs feature records |
| FCT-004 | Incorrect integrations | Partial (integration claims, model-judged) | 6 | M | CMP-G05 | vs integration records |
| FCT-005 | Incorrect certification claims | Partial (certification claims, model-judged; high priority) | 6 | M | FCT-CE01 (type certification) | vs approved certification claims |
| FCT-006 | Outdated company information | Partial (company claims, model-judged) | 6 | M | knowledge base | vs company facts (HQ, founding, leadership, size) |
| FCT-007 | Incorrect competitor comparisons | Planned | 6 | L | CMP-G09 | vs product graph (both sides) |
| FCT-008 | Unsupported performance claims | Planned | 6 | M | FCT-CE01 | Statements lacking evidence |
| FCT-009 | Missing product information | Planned | 6 | M | CMP-G01..05 | Expected facts absent from answers |
| FCT-010 | Source-level tracing | Planned | 6 | L | VIS-009, PGS-002 | Citations + cited page content |
| FCT-011 | Issue prioritization | Tested (documented formula: claim type, raised at 3+ answers) | 6 | M | FCT-001..009 | Derived (documented formula) |
| FCT-012 | Suggested correction | Planned | 6 | M | FCT-010, Module H | LLM drafts grounded in approved claims |
| FCT-013 | Historical issue tracking | Tested (occurrences, first/last seen, resolve/dismiss/reopen) | 6 | S | issues model | Stored issues and status history |
| FCT-014 | Brand sentiment monitoring | Planned | 6 | S | VIS-006 | Reuses Module A sentiment |
| FCT-015 | Publisher analysis | Planned | 6 | M | VIS-013 | Derived from citation domains |
| FCT-016 | Review monitoring | Planned | 6+ | M | CMP-014 | Licensed/permitted review sources |
| FCT-017 | Reputation alerts | Planned | 6 | M | FCT-001..016, notifications | Derived |

### 2.2 Claim Evidence Management (differentiator)

| ID | Feature | Status | Phase | Complexity | Depends on | Data source / provider |
| --- | --- | --- | --- | --- | --- | --- |
| FCT-CE01 | Claim registry: claim text | Tested | 6 | S | brands, products | User input, extraction from own pages |
| FCT-CE02 | Claim type (pricing, feature, integration, certification, performance, company, comparison, other) | Tested | 6 | S | FCT-CE01 | User input |
| FCT-CE03 | Supporting URL or document | Partial (source URL; no document upload) | 6 | M | storage, knowledge_documents | URLs, uploads |
| FCT-CE04 | Evidence source (internal doc, public page, third-party audit, customer data) | Planned | 6 | S | FCT-CE03 | User input |
| FCT-CE05 | Verification date | Tested | 6 | S | FCT-CE03 | User input / system |
| FCT-CE06 | Responsible owner | Planned | 6 | S | memberships | User assignment |
| FCT-CE07 | Approval status and workflow (draft → in review → approved / rejected → retired) | Planned | 6 | M | approval_requests | Workflow |
| FCT-CE08 | Review date and reminders | Planned | 6 | S | scheduler, notifications | System |
| FCT-CE09 | Expiry date (where applicable) and auto-expiry | Planned | 6 | S | scheduler | System |

## 3. Feature group specs

### 3.1 Claim Evidence Management (FCT-CE01 to FCT-CE09)

- **Description:** A versioned register of the brand's authoritative claims. Each claim carries evidence, owner, approval and lifecycle dates. It is the source of truth for FactCheck comparisons, Content Studio fact checks and agent writing.
- **User:** product marketer (author), legal/compliance (approver), content writers and agents (consumers).
- **Journey:** Settings → Knowledge Base → Claims → "New claim" (or accept claims extracted from own pages) → attach evidence → submit for review → the approver approves → the claim becomes usable → a reminder arrives before the review date → on expiry the claim is automatically marked expired and dependent content is flagged.
- **Inputs:** claim text, type, product/brand, evidence (URL, uploaded document, or knowledge document), source type, verification date, owner, review date, expiry date.
- **Outputs:** `brand_claims` (versioned), `claim_evidence`, approval history, notifications.
- **Data:** `brand_claims`, `claim_evidence`, `knowledge_documents`, `approval_requests`, `notifications`, `audit_logs`.
- **API:** `GET|POST /api/v1/orgs/{orgId}/claims`; `GET|PATCH /api/v1/orgs/{orgId}/claims/{id}`; `POST .../claims/{id}/evidence`; `POST .../claims/{id}/submit`; `POST .../claims/{id}/approve`; `POST .../claims/{id}/reject`.
- **Dependencies:** storage, approvals foundation, scheduler, knowledge base.
- **Permissions:** `claim:read`, `claim:write`, `claim:approve` (separate from write; the author cannot approve their own claim when the org enables four-eyes).
- **Acceptance criteria:**
  1. A claim cannot be approved without ≥ 1 evidence item and a verification date.
  2. Editing an approved claim's text creates a new version in `draft`. The prior approved version stays in effect until the new one is approved.
  3. Expired claims are excluded from FactCheck truth sets and agent context automatically, within one scheduler cycle of expiry.
  4. Review reminders go to the owner N days before the review date (configurable).
  5. Every state change is written to `audit_logs` with actor and timestamp.
  6. Uploaded evidence is malware-scanned or type-restricted, and stored in tenant-scoped object storage paths.
- **Testing:** state machine unit tests; permission tests (write vs approve, four-eyes); expiry scheduler integration test; tenant isolation on claims and evidence.
- **External requirements:** none.
- **Complexity:** M.

### 3.2 Inaccuracy detection (FCT-001 to FCT-009)

- **Description:** Extract factual statements about the brand from each answer and compare them with approved claims and product-graph facts. Classify each statement as consistent, contradicted, unsupported (no claim to compare against) or outdated. Also detect missing expected facts.
- **Journey:** New answer snapshots arrive (Module A) → a fact-check job extracts statements → compares them → creates or updates issues → the user reviews the FactCheck queue sorted by priority.
- **Inputs:** answer snapshot, approved claims, graph facts (pricing, features, integrations, certifications, company info, comparisons).
- **Outputs:** `factcheck_issues` (org, brand, issue type, statement excerpt + offsets, snapshot id, engine, contradicted claim/fact id, verdict, confidence, model/version, status: open/acknowledged/in_progress/resolved/dismissed, first_seen, last_seen, occurrence count).
- **API:** `GET /api/v1/orgs/{orgId}/factcheck/issues?type&status&engine`; `GET|PATCH .../factcheck/issues/{id}`; `POST .../factcheck/runs` (async re-check).
- **Permissions:** `factcheck:read`, `factcheck:write`.
- **Acceptance criteria:**
  1. Each issue quotes the exact answer excerpt (with offsets) and the claim or fact it contradicts, side by side.
  2. A statement is "contradicted" only when an approved claim or verified fact exists. Otherwise it is "unsupported", shown as a separate, lower-severity class.
  3. Recurring identical issues across runs increment the occurrence count instead of creating duplicates.
  4. Verdicts are labelled model-assessed with the model and version. Users can override, and overrides are retained.
  5. An evaluation set with ≥ 90 % precision on "contradicted" is required before GA.
- **Testing:** structured-output validation; evaluation harness; prompt-injection tests (answer text that tries to instruct the checker); dedup tests.
- **External requirements:** LLM provider (metered).
- **Complexity:** L.

### 3.3 Source tracing, prioritization and corrections (FCT-010 to FCT-013)

- **Description:** For each issue, find the cited sources (and their page snapshots) containing the incorrect statement. Rank issues. Draft corrections and track issue history.
- **Prioritization (documented default):** `priority = severity(type) × engine reach weight × occurrence frequency × prompt commercial intent`. Factor values are shown in the UI.
- **Outputs:** source links per issue (citation id, URL, matched excerpt, match confidence); suggested corrections (target: own page edit, publisher outreach, claim update) as Content Studio drafts; status history.
- **API:** `GET .../factcheck/issues/{id}/sources`; `POST .../factcheck/issues/{id}/corrections` (creates a draft or task); `GET .../factcheck/issues/{id}/history`.
- **Permissions:** `factcheck:read`, `content:write`, `project:write` (create tasks).
- **Acceptance criteria:**
  1. A source is "likely origin" only if the cited page text contains a matching statement (stored excerpt). Otherwise it is listed only as "cited in answer".
  2. Suggested corrections use only approved claims as facts.
  3. Resolving an issue requires a resolution note. The issue reopens automatically if it recurs after resolution.
- **Testing:** tracing match tests on fixture pages; reopen-on-recurrence test.
- **Complexity:** L.

### 3.4 Reputation monitoring (FCT-014 to FCT-017)

- **Description:** Brand sentiment trends (from Module A), publisher analysis (which domains shape answers about the brand, their sentiment and accuracy record), review monitoring (Module C sources) and reputation alerts.
- **API:** `GET /api/v1/orgs/{orgId}/reputation/summary`; `GET .../reputation/publishers`; alerts via `/alerts`.
- **Permissions:** `factcheck:read`, `alert:write`.
- **Acceptance criteria:**
  1. Publisher views list domain, citation count, issues linked and sentiment, all drillable to evidence.
  2. Alerts fire for new high-priority issues, sentiment drops beyond a configured threshold, and new negative reviews (when review sources are connected). Deduplicated per period.
- **Complexity:** M.

## 4. Honesty and data-integrity rules

1. "Incorrect" requires an approved claim or verified fact to compare against. Without one, the statement is "unsupported", never "false".
2. Model verdicts are labelled model-assessed and are overridable.
3. Source tracing distinguishes "contains the incorrect statement" from "was merely cited".
4. Corrections never introduce claims that are not approved.
5. Answer text and cited pages are untrusted input to LLM steps and are delimited.

## 5. Open questions and risks

- Extraction of claims from own pages needs human confirmation; there is a risk of false authority.
- Legal review requirements (four-eyes approval) vary by customer. Make them configurable per org.
- Publisher outreach workflows (contacting third-party sites) may belong in Projects (Module I) and are out of scope here.
- High LLM cost if every snapshot is fact-checked. Options: sample, check only material changes (VIS-025), or check by priority prompts.
