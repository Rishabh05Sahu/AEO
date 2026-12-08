# Module J — Sheets, Skills and Collaboration (COL)

## 1. Purpose
Bulk operations (Sheets), reusable agent instructions (Skills) and team/agency collaboration across all modules.

- **Users:** marketers doing bulk research, ops/agency teams, admins.
- **Graph connection:** sheets read/write graph entities (prompts, pages) in bulk; skills shape every AI output; collaboration features (comments, notifications, activity) attach to any entity.

## 2. Feature inventory

| ID | Feature | Status | Phase | Complexity | Depends on | Data source / provider |
| --- | --- | --- | --- | --- | --- | --- |
| COL-01 | Structured tables (sheets) | Tested (ADR 0027) | 10 | L | PLT | Internal |
| COL-02 | Bulk prompt research | Planned | 10 | M | COL-01, PRM | Own data + LLM |
| COL-03 | Bulk page analysis | Planned | 10 | M | COL-01, PGS | Page inventory |
| COL-04 | Bulk content operations | Planned | 10 | M | COL-01, CNT | LLM |
| COL-05 | Row-based agent execution | Tested (1,000-row AI column: batches, per-row status, budget halt) | 10 | L | AGT runtime | Internal |
| COL-06 | Reusable sheet templates | Tested (prompt research, content ideas) | 10 | M | COL-01 | Internal |
| COL-07 | Bulk data transformation | Planned | 10 | M | COL-01 | Internal |
| COL-08 | Output comparison (model/prompt variants) | Planned | 10 | M | COL-05 | Internal |
| COL-09 | Filtering and exporting (CSV/JSON) | Tested (filtered CSV/JSON, formula-safe) | 10 | S | COL-01 | Internal |
| COL-10 | Skill: brand writing guidelines | Tested (skills used by AI columns) | 7 | S | COL-16 | Customer-supplied |
| COL-11 | Skill: research procedures | Planned | 9 | S | COL-16 | Customer-supplied |
| COL-12 | Skill: content standards | Tested | 7 | S | COL-16 | Customer-supplied |
| COL-13 | Skill: reporting templates | Planned | 9 | S | COL-16 | Customer-supplied |
| COL-14 | Skill: marketing procedures | Planned | 9 | S | COL-16 | Customer-supplied |
| COL-15 | Skill: approval policies | Planned | 9 | M | COL-16, approvals | Customer-supplied |
| COL-16 | Skill versioning & org scoping | Tested (versions recorded per cell) | 7 | M | PLT | Internal |
| COL-17 | Skill: industry-specific workflows (platform-provided) | Partial (3 library skills, copied on use) | 10 | M | COL-16 | Platform library |
| COL-18 | Team members | Tracked as PLT-04 | 1 | M | PLT | Internal |
| COL-19 | Multiple brands | Tracked as PLT-08 | 1–2 | M | PLT | Internal |
| COL-20 | Agencies and client workspaces | Planned | 15 | XL | PLT tenancy | Internal |
| COL-21 | Organization roles | Tracked as PLT-05 | 1 | M | PLT | Internal |
| COL-22 | Project permissions | Planned | 10 | M | AGT projects | Internal |
| COL-23 | Document comments | Planned | 7 | M | — | Internal |
| COL-24 | Mentions | Planned | 7 | S | COL-25 | Internal |
| COL-25 | Notifications (in-app, email, Slack) | Planned | 3+ | M | PLT | Email/Slack providers |
| COL-26 | Shared dashboards | Planned | 10 | M | VIS dashboards | Internal |
| COL-27 | External report links | Planned | 10 | M | reporting | Internal |
| COL-28 | Activity feeds | Planned | 8 | M | `activity_logs` | Internal |

## 3. Feature group specs

### 3.1 Sheets (COL-01..09)
- **Description:** Typed tables whose columns can be data, formulas or **AI/agent columns** that run per row as background jobs.
- **Journey:** Sheets → *New from template* (e.g. "Prompt research: 200 seed keywords") → paste/import rows → add AI column with skill → *Run* (cost estimate shown first) → rows fill progressively → filter → export or push rows into prompt library.
- **Inputs:** rows, column definitions, skill, model. **Outputs:** cell values with per-cell status, cost, provenance.
- **Data:** sheets, sheet_columns, sheet_rows/cells (new; JSONB cells with versioning), `job_runs`, `usage_events`.
- **API:** `…/sheets` CRUD, `POST …/sheets/{id}/columns/{colId}/run`, `GET …/sheets/{id}/export?format=csv|json`.
- **Permissions:** `sheet:read`, `sheet:write`, `agent:run` for AI columns.
- **Acceptance:** 1. A 1,000-row AI column runs in batches with concurrency limits and a pre-run cost estimate. 2. Re-running only processes changed or failed rows. 3. Row run failures are isolated per row. 4. Export respects filters. 5. Run halts when org budget is reached.
- **Testing:** batching/idempotency integration tests, export tests, quota tests.
- **Complexity:** L.

### 3.2 Skills (COL-10..17)
- **Description:** Versioned markdown instruction sets with metadata (type, scope, owner), attached to agents, content generation and sheet columns.
- **Data:** `skills` (+ skill versions).
- **API:** `…/skills` CRUD, `POST …/skills/{id}/versions`, `GET …/skills/{id}/versions/{v}`.
- **Permissions:** `skill:read`, `skill:write`.
- **Acceptance:** 1. Runs record the exact skill version used. 2. Skills are visible only within their organization (platform library skills are read-only copies). 3. Skill content is inserted as instructions only by the system, never from external data.
- **Complexity:** M.

### 3.3 Collaboration (COL-18..28)
- **Description:** Members, brands, agency/client hierarchy, project-level permissions, comments/mentions, notifications, shared dashboards, external links, activity feeds.
- **Agency model (COL-20):** an agency organization manages client organizations through explicit `organization_links` with scoped grants; agency staff get memberships in client orgs derived from grants, so RLS remains per-organization. No cross-tenant queries except agency roll-up reports computed per authorized client.
- **API:** `…/members`, `…/notifications`, `…/comments?entityType&entityId`, `…/share-links`, `…/activity`.
- **Permissions:** `member:manage`, `comment:write`, `dashboard:share`, `report:share`.
- **Acceptance:** 1. External links are read-only, revocable, expire, and expose only the shared report's data. 2. Mentions notify only users with access to the entity. 3. Agency staff lose client access immediately when a grant is revoked.
- **Testing:** permission tests, cross-tenant tests for agency links, link-expiry tests.
- **Complexity:** XL (agency), M (others).

## 4. Risks / open questions
- Sheet cell storage at scale (JSONB vs columnar) — revisit with real usage.
- Agency roll-ups vs strict per-org RLS — design ADR at Phase 15.
