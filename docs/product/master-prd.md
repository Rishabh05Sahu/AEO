# Master PRD — Acknowleg

_Owner: Product/CTO · Last updated 2026-11-29 · Status of this document: living._

This is the index of the product requirements. Per-feature requirements (description, user, journey, inputs, outputs, data, API, dependencies, permissions, acceptance criteria, tests, providers, complexity) live in the module files under [`prd/`](prd/). Those files are the single source of truth for feature status.

## 1. Scope summary
A multi-tenant AI marketing intelligence and execution platform: understand what buyers ask AI, how the brand appears and why, which sources and competitors shape answers, how AI crawlers see the site — then create content, run projects and agents, and measure impact through traffic, leads, pipeline and revenue. Benchmark: Profound (broad parity) plus B2B SaaS differentiators. See [product-vision.md](product-vision.md).

## 2. Module map

| Module | Code | PRD file | First phase |
| --- | --- | --- | --- |
| Platform foundation (identity, tenancy, jobs, metering…) | PLT | [platform-foundation.md](prd/platform-foundation.md) | 1 |
| A — AI Visibility Intelligence | VIS | [module-a-visibility.md](prd/module-a-visibility.md) | 2 |
| B — Prompt & Demand Intelligence | PRM | [module-b-prompts-demand.md](prd/module-b-prompts-demand.md) | 2–3 |
| C — Competitor Intelligence | CMP | [module-c-competitors.md](prd/module-c-competitors.md) | 2–4 |
| D — Agent Analytics & Website Intelligence | CRW | [module-d-agent-analytics.md](prd/module-d-agent-analytics.md) | 5 |
| E — Pages & Content Intelligence | PGS | [module-e-pages.md](prd/module-e-pages.md) | 5 |
| F — FactCheck & Brand Reputation | FCT | [module-f-factcheck.md](prd/module-f-factcheck.md) | 6 |
| G — Shopping Intelligence | SHP | [module-g-shopping.md](prd/module-g-shopping.md) | 13 |
| H — Content Studio | CNT | [module-h-content-studio.md](prd/module-h-content-studio.md) | 7 |
| I — AI Marketer, Opportunities, Projects, Agents | AGT | [module-i-ai-marketer-agents.md](prd/module-i-ai-marketer-agents.md) | 8–9 |
| J — Sheets, Skills, Collaboration | COL | [module-j-sheets-skills-collaboration.md](prd/module-j-sheets-skills-collaboration.md) | 7–10 |
| K — Advertising & Revenue Intelligence | ADV / REV | [module-k-advertising-revenue.md](prd/module-k-advertising-revenue.md) | 11–12 |
| L — API, MCP, Enterprise | API | [module-l-api-mcp-enterprise.md](prd/module-l-api-mcp-enterprise.md) | 14–15 |
| Differentiators & shared intelligence graph | DIF | [differentiators.md](prd/differentiators.md) | 2 → ongoing |

Related: [feature-inventory.md](feature-inventory.md) · [user-journeys.md](user-journeys.md) · [roadmap.md](roadmap.md).

## 3. Global non-functional requirements

**Security**
- Server-side authentication and authorization on every request; hiding UI is never authorization.
- Secrets in a secrets manager (AWS Secrets Manager in production); integration credentials encrypted (KMS envelope encryption).
- OWASP ASVS L2 baseline; SSRF-guarded outbound fetching for crawlers and agents; CSP and secure cookies.
- External content (pages, answers, uploads, provider results) is untrusted data and never overrides system instructions.

**Multi-tenancy**
- Every customer-owned record has `organization_id`; PostgreSQL RLS forced on every tenant table; runtime role cannot bypass RLS (ADR 0005).
- Tenant-isolation test suite runs in CI against real Postgres.
- REST API, MCP and workers use the same domain services and tenant context as the web app.

**Performance & scale**
- Interactive pages: p95 server response < 500 ms for dashboard queries over 90 days of data for a typical org.
- Long work (> ~2 s or external calls) runs in workers; requests return job IDs.
- High-volume tables partitioned by time; rollup tables for dashboards; ClickHouse only with evidence (ADR 0010).

**Cost discipline**
- Every costly operation emits a usage event attributed to an organization (tokens, engine runs, crawled pages, browser minutes, agent steps).
- Quotas, concurrency limits, deduplication and caching on all paid calls; entitlements are configurable data, not code.

**Data provenance**
- Every metric records source type (measured, licensed, customer-supplied, public, model-estimated), collection method, collection date and confidence where relevant.
- Raw provider responses retained separately from normalized data (object storage + reference).

**Reliability**
- Jobs: idempotency keys, bounded retries with backoff, dead-letter queues; non-idempotent actions never auto-retried.
- RPO ≤ 24 h / RTO ≤ 4 h at first production milestone (RDS automated backups, PITR).

**Accessibility** — WCAG 2.2 AA for core flows: keyboard navigation, focus states, contrast, labelled controls, chart data available as tables.

**Internationalization** — Locale and region are first-class dimensions on prompts, runs and snapshots. UI English-first, with strings structured for later translation; dates, numbers and currencies locale-formatted; UTF-8 everywhere.

**Privacy & compliance** — GDPR/UK GDPR readiness (DPA, data export, deletion, configurable retention); SOC 2 controls planned before enterprise sales.

## 4. Global permissions model
- Principals: users (via memberships), API keys (org-scoped, scoped permissions), service principals for scheduled agents.
- Roles: `owner`, `admin`, `member`, `viewer` (code-defined, ADR 0007); custom roles later (API-16).
- Permissions: `resource:action` strings, e.g. `brand:write`, `prompt:write`, `visibility:read`, `content:publish`, `ads:read`, `ads:write`, `ads:approve`, `agent:run`, `agent:approve`, `integration:manage`, `member:manage`, `apikey:manage`, `audit:read`.
- Separation of duties: write vs publish/approve are distinct permissions; advertising read and write scopes are separate connections.
- Services check permissions, never role names. Agents and API keys can never exceed the permissions of the principal that created them.

## 5. Navigation map
Only implemented sections are linked; no page shows fictional metrics. Labelled DEMO data is allowed only in an isolated demo organization.

| Section | Items |
| --- | --- |
| OVERVIEW | Home · Command Center · Notifications |
| DISCOVER | AI Visibility · Prompt Intelligence · Prompt Volumes · Query Fanouts · Personas · Research Reports |
| MONITOR | Competitors · Citations · Sentiment · FactCheck · Pages · Crawler Analytics · Shopping · Benchmarking · Citation Decay |
| CREATE | Content Studio · Documents · Sheets · Content Calendar · Media · Skills |
| EXECUTE | AI Marketer · Opportunities · Projects · Agents · Workflow Builder · Active Runs |
| MEASURE | Advertising · Revenue Attribution · Analytics · Dashboards · Reports |
| INTEGRATIONS | AI Engines · CMS · CDN · CRM · Analytics · Advertising · Collaboration · API · MCP |
| SETTINGS | Brands · Products · Knowledge Base · Team · Roles · Billing · Security · Audit Logs |

## 6. Status legend

| Status | Meaning |
| --- | --- |
| Not planned | Explicitly out of scope for now. |
| Planned | Specified; not started. |
| In development | Being built in the current phase. |
| Implemented | Working end-to-end behaviour exists (data, service, API, UI where applicable). UI scaffolding alone never qualifies. |
| Tested | Implemented and covered by passing automated tests (unit + integration; e2e for user flows; tenant-isolation where applicable). |
| Production-ready | Tested, documented, observable, security-reviewed and deployed behind production infrastructure. |
| Blocked | Cannot proceed: missing credentials, provider access, legal/ToS review or upstream dependency. Reason recorded. |
