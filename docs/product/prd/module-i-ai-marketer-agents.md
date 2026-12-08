# Module I — AI Marketer, Opportunities, Projects and Agents (AGT)

## 1. Purpose
The execution pillar: a grounded AI analyst that answers "why" and "what next" from the customer's data, an engine that proactively surfaces opportunities, projects to execute them, and an agent/workflow runtime to automate repeatable marketing work safely.

- **Users:** heads of marketing/growth, marketers, ops, agencies.
- **Graph connection:** consumes the whole intelligence graph (prompts → answers → competitors → citations → pages → crawlers → traffic → revenue) and writes back actions (tasks, content, runs) whose results are measured.

## 2. Feature inventory

| ID | Feature | Status | Phase | Complexity | Depends on | Data source / provider |
| --- | --- | --- | --- | --- | --- | --- |
| AGT-01 | AI Marketing Analyst (grounded Q&A over org data) | Tested (9 read-only tools, cited answers, injection suite; ADR 0025) | 8 | XL | VIS, PRM, CMP, PGS data; AI provider | Org data + LLM |
| AGT-02 | Evidence display for analyst answers | Tested | 8 | M | AGT-01 | Org data |
| AGT-03 | Opportunity: declining AI visibility | Tested (week-over-week, ADR 0024) | 8 | M | VIS trends | Own metrics |
| AGT-04 | Opportunity: new competitor gains | Tested | 8 | M | CMP SoV | Own metrics |
| AGT-05 | Opportunity: citation losses | Tested (brand-domain citation share) | 8 | M | VIS citations | Own data |
| AGT-06 | Opportunity: emerging buying topics | Blocked (needs licensed demand data) | 8 | M | PRM trends | Demand observations |
| AGT-07 | Opportunity: missing comparison pages | Tested (from content-gap rules) | 8 | M | PGS, CMP | Page inventory |
| AGT-08 | Opportunity: outdated product claims | Tested (open FactCheck issues; claims verified 180+ days ago) | 8 | M | FCT | Claims/evidence |
| AGT-09 | Opportunity: new publisher opportunities | Tested | 8 | M | VIS citation domains | Citations |
| AGT-10 | Opportunity: content gaps | Tested (from content-gap rules) | 8 | M | CNT-05 | Own data |
| AGT-11 | Opportunity: high-intent prompts | Tested (keyword intent rule, labelled) | 8 | S | PRM intent | Own data |
| AGT-12 | Opportunity: technical issues | Partial (robots.txt blocks of answer/search crawlers; audits later) | 8 | M | CRW, PGS audits | Audits |
| AGT-13 | Convert opportunity → task/project | Tested | 8 | S | AGT-14 | Internal |
| AGT-14 | Project creation | Tested | 8 | M | PLT | Internal |
| AGT-15 | Objectives | Tested | 8 | S | AGT-14 | Internal |
| AGT-16 | Tasks | Tested | 8 | M | AGT-14 | Internal |
| AGT-17 | Task ownership | Tested | 8 | S | AGT-16 | Internal |
| AGT-18 | Deadlines | Tested | 8 | S | AGT-16 | Internal |
| AGT-19 | Connected prompts and pages | Partial (tracked prompts/competitors/domains as metrics) | 8 | S | PRM, PGS | Internal |
| AGT-20 | Connected agents | Planned | 9 | S | AGT-23 | Internal |
| AGT-21 | Project comments | Tested | 8 | S | COL comments | Internal |
| AGT-22 | Activity history | Tested | 8 | S | `activity_logs` | Internal |
| AGT-23 | Progress tracking | Tested | 8 | S | AGT-16 | Internal |
| AGT-24 | Results tracking (before/after metrics) | Tested (same definition and window as the baseline) | 8 | M | VIS, REV | Own metrics |
| AGT-25 | Natural-language workflow creation | Planned | 9 | L | AGT-26 | LLM → validated workflow JSON |
| AGT-26 | Visual node-based workflow editor | Partial (readable flow view + validated JSON editor; drag-and-drop canvas later) | 9 | XL | workflow schema | Internal |
| AGT-27 | Triggers | Partial (manual and scheduled; event triggers later) | 9 | M | events | Domain events |
| AGT-28 | Schedules | Tested (daily/weekly, acts as the owner) | 9 | M | scheduler | Internal |
| AGT-29 | Conditions | Tested | 9 | M | runtime | Internal |
| AGT-30 | Branching | Tested | 9 | M | runtime | Internal |
| AGT-31 | Loops | Planned (loops rejected by the validator in v1) | 9 | M | runtime (bounded) | Internal |
| AGT-32 | Iterations (over lists/sheet rows) | Planned | 9 | M | runtime, COL sheets | Internal |
| AGT-33 | AI model nodes | Tested (AI summary node, verified like the analyst) | 9 | M | `packages/ai` | LLM providers |
| AGT-34 | Research nodes | Partial (read nodes over the analyst tools) | 9 | M | CNT research | Own data |
| AGT-35 | Search nodes | Blocked (needs a licensed search API) | 9 | M | Search provider | Licensed search API |
| AGT-36 | Data transformation nodes | Planned | 9 | M | runtime | Internal |
| AGT-37 | Integration action nodes | Planned | 9 | L | INT framework | Providers |
| AGT-38 | CMS action nodes | Partial (publish approved content; approval required) | 9 | M | CNT-42 | CMS APIs |
| AGT-39 | Google Drive actions | Blocked (Google Drive credentials) | 9 | M | INT | Google Drive API |
| AGT-40 | Slack notifications | Blocked (Slack app credentials); in-app notify node instead | 9 | S | INT | Slack API |
| AGT-41 | Email actions | Blocked (email provider) | 9 | S | Email provider | Transactional email |
| AGT-42 | GitHub triggers | Blocked (GitHub App) | 9 | M | INT | GitHub webhooks/App |
| AGT-43 | Human approval nodes | Tested | 9 | M | `approval_requests` | Internal |
| AGT-44 | Run history | Tested | 9 | M | `workflow_runs`, `workflow_steps` | Internal |
| AGT-45 | Logs | Tested (step input/output/duration/AI calls) | 9 | M | `agent_tool_calls` | Internal |
| AGT-46 | Versioning (agents, workflows) | Tested (runs pinned to their version) | 9 | M | `agent_versions`, `workflow_versions` | Internal |
| AGT-47 | Error handling | Tested | 9 | M | runtime | Internal |
| AGT-48 | Retry controls | Tested (read-only auto-retry; side effects manual) | 9 | M | runtime | Internal |
| AGT-49 | Usage limits | Tested (steps, AI calls, active time; limit_reached) | 9 | M | PLT metering | Internal |
| AGT-50 | Pause and resume | Tested (checkpointed; no re-execution) | 9 | L | durable engine | Engine TBD (ADR 0010) |
| AGT-51 | Tool allowlist & explicit permissions | Tested (node and tool allowlist; per-step permission re-check) | 9 | M | PLT permissions | Internal |

## 3. Feature group specs

### 3.1 AI Marketing Analyst (AGT-01, 02)
- **Description:** Chat interface answering questions like "why did our visibility decline?", "which prompts should we prioritise?", "what should we do this week?". Uses read-only, tenant-scoped tools (metric queries, snapshot search, page lookup) — never raw SQL.
- **Journey:** AI Marketer → ask → analyst plans tool calls → returns answer with cited evidence cards (metric, snapshot, page, date range) → *Create task* from any recommendation.
- **Inputs:** question, scope (brand, date range, engines). **Outputs:** answer, evidence list, confidence/limitations, suggested actions.
- **Data:** conversation table (new), `agent_tool_calls`, `usage_events`; reads all authorized modules.
- **API:** `POST /api/v1/orgs/{orgId}/analyst/conversations`, `POST …/conversations/{id}/messages` (streamed), `GET …/conversations/{id}`.
- **Permissions:** `analyst:use`; tools inherit caller's read permissions (a viewer's analyst cannot read revenue if the viewer cannot).
- **Acceptance:** 1. Every factual claim about the customer's data references a tool result. 2. When data is insufficient the answer says so. 3. Tool calls are executed under the caller's tenant context (RLS) — tested cross-tenant. 4. Token budget per conversation and per org enforced. 5. Content retrieved from web pages/answers is quoted as data; prompt-injection fixtures do not change behaviour.
- **Testing:** tool unit tests, golden conversations with fixture data, injection suite, permission-inheritance tests.
- **Complexity:** XL.

### 3.2 Opportunity Engine (AGT-03..13)
- **Description:** Scheduled detectors (one per opportunity type) produce deduplicated, scored opportunities with evidence; users dismiss, snooze or convert.
- **Data:** `opportunities` (new: type, score, evidence refs, status, detector version), `notifications`.
- **API:** `GET …/opportunities?type&status`, `PATCH …/opportunities/{id}`, `POST …/opportunities/{id}/convert`.
- **Permissions:** `opportunity:read`, `opportunity:write`, `project:write`.
- **Acceptance:** 1. Each detector is deterministic given inputs and thresholds, which are configurable per org. 2. Same underlying condition never produces duplicate open opportunities. 3. Converted opportunities link to the created task/project. 4. Detector runs are metered jobs.
- **Testing:** unit tests per detector with fixture time series; dedup tests.
- **Complexity:** L overall.

### 3.3 Projects (AGT-14..24)
- **Description:** Projects with objectives, tasks, owners, deadlines, links to prompts/pages/agents, comments, activity, progress and results (metric baseline vs current).
- **Data:** `projects`, tasks (new), `activity_logs`, comments.
- **API:** `…/projects` CRUD, `…/projects/{id}/tasks` CRUD, `GET …/projects/{id}/results`.
- **Permissions:** `project:read`, `project:write`, `project:manage` (delete/archive).
- **Acceptance:** 1. Task assignment limited to members of the org. 2. Results show baseline captured at link time and current value with the same metric definition. 3. All changes appear in activity history.
- **Complexity:** M.

### 3.4 Agent Builder & runtime (AGT-25..51)
- **Description:** Workflow definitions are versioned JSON graphs (nodes, edges, config) validated by Zod. Runs execute on workers via a durable engine with step-level history.
- **Journey:** Agents → *New* → describe in natural language → system drafts a workflow (validated; unknown tools rejected) → edit visually → test run on sample input → publish version → trigger/schedule → monitor runs → approve gated steps.
- **Data:** `agents`, `agent_versions`, `workflows`, `workflow_versions`, `workflow_nodes`, `workflow_runs`, `workflow_steps`, `agent_tool_calls`, `approval_requests`, `skills`, `usage_events`.
- **API:** `…/workflows` CRUD, `POST …/workflows/{id}/versions`, `POST …/workflows/{id}/runs`, `GET …/runs/{id}`, `POST …/runs/{id}/pause|resume|cancel`, `POST …/approvals/{id}/decision`.
- **Permissions:** `agent:read`, `agent:write`, `agent:run`, `agent:approve`; each tool additionally requires its own permission (e.g. `content:publish`, `ads:write`).
- **Safety rules (mandatory):**
  - Tools come from a code-defined **allowlist**; no shell, no arbitrary HTTP to internal networks, no access to secrets or environment.
  - Outbound HTTP via a guarded fetcher (DNS resolution check, private-IP/metadata-endpoint blocking, size and time limits).
  - Every run executes with an explicit principal (user or service account) and tenant context; permissions are checked per tool call.
  - Loops and iterations have hard caps; runs have token, cost, step and wall-clock limits.
  - Customer-facing actions (publish, send email, ad changes) require approval when the org policy says so; the server enforces it.
  - Non-idempotent steps are not auto-retried; they require an idempotency key or manual retry.
  - All tool inputs/outputs are logged (with secret redaction) and viewable in run history.
- **Acceptance:** 1. A workflow referencing a non-allowlisted tool fails validation. 2. A run cannot exceed its configured budgets; it stops with status `limit_reached`. 3. A paused run resumes from the last completed step without re-executing completed side effects. 4. Approval nodes block until decided; rejection ends the branch. 5. Run history shows every step input, output, duration, cost and error.
- **Testing:** workflow schema validation tests, runtime tests with fake tools, budget tests, approval-bypass security tests, SSRF tests for the fetcher, prompt-injection fixtures.
- **External providers:** Slack, Google Drive, GitHub, email — official APIs only; durable engine selection (Temporal / Step Functions / Inngest) is an ADR at Phase 9 start.
- **Complexity:** XL.

## 4. Risks / open questions
- Analyst hallucination — mitigated by tool grounding and evidence requirements.
- Agent cost runaway — hard limits and metering.
- Prompt injection via crawled pages and answers — data/instruction separation, tool permission checks, approval gates.
- Open: durable engine choice; whether NL workflow creation ships with or after the visual editor.
