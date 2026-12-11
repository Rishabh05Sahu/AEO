# Roadmap

_Last updated 2026-11-29. Phases are sequential by default; later phases may overlap once their dependencies are met. A phase is complete only when its exit criteria pass with typecheck, lint, tests and production build green._

## Phase 0 — Inspection & planning ✅ (in progress → closing)
- **Objective:** understand the starting state; document product, architecture and decisions.
- **Scope:** repository inspection (empty greenfield directory; Node 24, pnpm 12, Docker available), version checks, PRD, feature inventory, architecture, database design, security model, ADRs 0001–0010, roadmap.
- **Exit:** documents in `docs/` committed; decisions recorded.

## Phase 1 — Foundation
- **Objective:** a working, secure, multi-tenant base application.
- **Scope:** PLT-01, 03–14, 16.
- **Tasks:** monorepo (pnpm + Turborepo) → TS strict config → Docker Compose Postgres 18 → Prisma 7 schema (identity, tenancy, workspace, jobs) + migrations → DB roles (`agp_app`) + RLS policies → `withTenant` / `withUser` → Better Auth email/password → organizations, memberships, permissions → app shell, design tokens, shadcn/ui, org switcher → brands CRUD (UI + `/api/v1`) → error envelope, pino logging, request IDs → storage interface + local driver → jobs package (pg-boss, `job_runs`) + workers app → Vitest unit/integration + tenant-isolation suite → Playwright e2e → GitHub Actions CI → docs (local development, status).
- **Dependencies:** Docker locally; no cloud credentials required.
- **Exit criteria:** sign-up → create org → create brand works in the browser; tenant-isolation suite passes as `agp_app`; job enqueue → worker → succeeded integration test passes; CI green.

## Phase 2 — First vertical slice: monitoring end-to-end
- **Objective:** real prompt monitoring with traceable evidence.
- **Scope:** competitors, websites, prompts and prompt groups, answer-engine adapter interface (ADR 0009), first live adapter(s) where credentials exist (e.g. an official model API labelled `api_model` / `api_search_grounded`), fixture adapter for tests, prompt-run jobs, raw response storage, normalization (mentions, positions, citations), visibility metrics, dashboard with evidence drill-down, audit logs, usage metering, entitlements v1, invitations, rate limiting, S3 driver interface, demo org (labelled DEMO).
- **Dependencies:** API keys for at least one provider; otherwise live connectivity marked Blocked and only fixtures run (never displayed as real data).
- **Exit:** a user runs prompts against a configured engine and inspects the stored answer, extracted mentions and citations behind each dashboard number; reruns are deduplicated; costs metered per org.

## Phase 3 — Prompt & demand intelligence (PRM)
- **Scope:** prompt discovery, libraries, intent/buying-stage classification, topic clusters, fanouts, related/follow-up questions, persona/geo/language prompts, trends, opportunity scoring, demand observations with provenance (measured/licensed/customer/public/estimated), notifications v1.
- **Dependencies:** licensed demand data sources (commercial review); GSC connection (REV-02) optional.
- **Exit:** every demand figure shows source, date and confidence; no invented volumes.

## Phase 4 — Competitor intelligence (CMP) + SaaS Product Graph
- **Scope:** competitor discovery, SoV, citation tracking, prompt overlap, landing/pricing/feature/integration/changelog monitoring, reviews, battlecards (DIF-05), product graph (DIF-01), pricing/feature monitoring (DIF-09), generic product model (SHP-15).
- **Dependencies:** SSRF-safe crawler fetcher, robots.txt compliance.
- **Exit:** competitor changes detected with before/after evidence; battlecards cite evidence.

## Phase 5 — Website, crawler analytics & pages (CRW, PGS)
- **Scope:** sitemap discovery, crawler, page inventory and categorization, audits (robots, sitemap, structured data, JS rendering, accessibility, performance), CDN/hosting log ingestion (Cloudflare first), verified bot detection, crawler alerts, AI referral traffic, GSC integration, integration health.
- **Dependencies:** CDN provider access; headless rendering worker (resource-limited).
- **Exit:** crawler events, audits and page inventory live for a connected site; crawler data kept separate from citation/indexing data.

## Phase 6 — Brand knowledge & FactCheck (FCT, DIF-06)
- **Scope:** knowledge sources/documents/chunks, embeddings, brand claims with evidence, claim extraction from answers, mismatch detection, source tracing, issue workflow, sentiment and reputation alerts, review monitoring.
- **Exit:** a wrong pricing claim in a captured answer creates one prioritized issue linked to evidence and sources.

## Phase 7 — Content Studio (CNT) + Skills v1
- **Scope:** research, briefs, calendar, generation by content type, optimization scoring, Tiptap editor, versions, comments, approvals, sharing, CMS integrations (WordPress first), scheduled publishing, rollback, experiments (DIF-07), skills (COL-10, 12, 16).
- **Exit:** brief → draft → approval → publish to a real CMS test site with idempotent publishing and recorded result.

## Phase 8 — AI Marketer, Opportunities, Projects (AGT-01..24)
- **Scope:** grounded analyst with read-only tenant-scoped tools, opportunity detectors, projects/tasks/results, activity feeds.
- **Exit:** analyst answers cite tool results; injection test suite passes; opportunities convert to tasks with baselines.

## Phase 9 — Agents & Workflow Builder (AGT-25..51)
- **Decision first:** ADR selecting the durable workflow engine (Temporal, AWS Step Functions, Inngest or a Postgres-backed state machine on pg-boss).
- **Scope:** workflow schema, visual editor, NL creation, triggers/schedules, nodes, approvals, run history, versioning, budgets, pause/resume, Slack/Drive/GitHub/email actions.
- **Exit:** a scheduled workflow with an approval node runs, pauses for approval, resumes, and never exceeds budget; safety tests pass.

## Phase 10 — Sheets, Skills, Collaboration (COL)
- **Scope:** sheets with AI columns and row-based agent runs, templates, exports, skills library, project permissions, mentions, shared dashboards, external report links, scheduled reports, real-time editing (Yjs).
- **Exit:** 1,000-row AI column runs within quotas with per-row status and export.

## Phase 11 — Advertising (ADV)
- **Scope:** Google/Meta/LinkedIn read connections and reporting, derived metrics, recommendations, creative drafts, competitor ad research, alerts, approved modifications with write scopes.
- **Dependencies:** developer tokens / app reviews — start applications in Phase 8.
- **Exit:** real ad account syncs; an approved budget change executes once and is audited.

## Phase 12 — Revenue attribution (REV, DIF-02/03/04/08)
- **Scope:** GA4, HubSpot, Salesforce, Pipedrive, Stripe; first-party tracking; AI-referrer classification; direct/assisted/influenced attribution; contribution by content/prompt/campaign; buyer journey; landing-page conversion; predictive visibility (gated by backtests).
- **Exit:** funnel from AI-referred visit to closed revenue for a connected test CRM, labelled by attribution class.

## Phase 13 — Shopping (SHP)
- **Scope:** catalog ingestion, SKU tracking, shopping visibility/placement, accuracy, feed health, listing optimization, marketplace connectors (Amazon only after ToS review).
- **Exit:** imported catalog monitored in at least one engine that legitimately exposes product results.

## Phase 14 — Public API & MCP (API)
- **Scope:** API keys and scopes, public REST with OpenAPI, webhooks, exports, MCP server, public rate limits, billing (Stripe).
- **Exit:** cross-tenant and scope-misuse API tests pass; MCP tools use domain services.

## Phase 15 — Enterprise, agency & AWS hardening
- **Scope:** agency workspaces, SSO/SCIM, custom roles, data export/deletion/retention; Terraform for ECS Fargate (web, workers, scheduler), RDS PostgreSQL (Multi-AZ, PITR), SQS driver, EventBridge schedules, S3 + CloudFront, WAF, Secrets Manager, KMS, CloudWatch dashboards/alarms, OpenTelemetry.
- **Exit:** infrastructure reproducible from Terraform; restore drill passes; load test meets NFRs.

## Phase 17 — Gap closure vs Profound and the sales layer (planned 2026-12-11)
Order: items that need no outside account first; each ships with tests, docs and a deploy.

| Step | Item | Scope | Outside dependency |
| --- | --- | --- | --- |
| 1 | A7 Multi-language tracking | `language` per prompt (BCP 47); engines asked to answer in it; filter and column; suggestions per language | none |
| 2 | C1.7 Store events from the tracking script | `statwide.track('add_to_cart' / 'begin_checkout' / 'purchase', …)`; purchases become orders (source `tracker`) in Results; funnel steps per assistant | none |
| 3 | A16 PDF reports | PDF of the client report and of the weekly report; scheduled emails attach it | none (email needs Resend DNS) |
| 4 | WhatsApp instant follow-up | C2.2 follow-up sent as an approved WhatsApp template when the lead left a phone number | WhatsApp Business number + template |
| 5 | C2.5 E-commerce chat | Website assistant recommends catalog products (Shopify/WooCommerce), links with add-to-cart permalinks | none |
| 6 | C2.6 AI-visitor retargeting | Meta website custom audience by rule (AI-assistant referral or UTM) minus purchasers, through the brand's pixel | client's Meta pixel |
| 7 | C3.2 Salesforce and Zoho CRM | OAuth, read-only contact/deal sync into attribution, lead push | developer orgs to verify live |
| 8 | C3.1 Google Ads and C3.4 LinkedIn Ads live | Daily spend sync into Results (replaces file import); Google offline conversion upload | Google Ads developer token; LinkedIn Marketing API approval |
| 9 | A17 Agency mode | Agency dashboard across client organizations; client reports on the agency's own domain (Caddy on-demand TLS, verified by DNS) | agency DNS |
| 10 | Billing live | Already built on Paddle (BIL-01..03); verify in sandbox, then live | Paddle account and keys |

Ops alongside: off-server backup copies and an external uptime alert.

## First production-ready milestone
**Definition:** Phase 2 complete **plus** a minimal AWS deployment (ECS Fargate web + workers, RDS PostgreSQL with backups, S3, Secrets Manager, CloudWatch logs/alarms, WAF in front of the app) **plus** a security review (threat model walkthrough, tenant-isolation suite green against the deployed database role, dependency audit, auth/session review, SSRF review). Only then may real customers be onboarded. AWS items pulled forward from Phase 15 as needed.

## Risk register

| # | Risk | Likelihood | Impact | Mitigation | Owner |
| --- | --- | --- | --- | --- | --- |
| R1 | Answer-engine terms prohibit automated consumer-UI collection; APIs differ from consumer answers | High | High | Official APIs and licensed data first; collection method stored and shown (ADR 0009); legal review per engine; mark Blocked rather than circumvent | CTO + Legal |
| R2 | Data provenance misrepresented (API answers or estimates shown as measured) | Medium | High | Provenance fields mandatory in schema; UI labels; review checklist; no invented volumes | Product |
| R3 | AI call costs exceed revenue | High | High | Metering, quotas, dedup/caching, batch APIs, model tiering, per-org budgets, cost dashboards | CTO |
| R4 | Cross-tenant data leak | Low | Critical | RLS forced + app checks + repository scoping; isolation suite in CI; non-bypass runtime role; security review | CTO |
| R5 | Scope creep across 12 modules | High | High | Phase exit criteria; vertical slices; feature inventory as source of truth | Product |
| R6 | LLM nondeterminism makes metrics noisy | High | Medium | Multiple samples per prompt, confidence intervals, sample sizes displayed, trend smoothing documented | Data |
| R7 | Provider API changes/deprecations break adapters | Medium | Medium | Adapter contract tests with recorded fixtures, health checks, version pinning, alerting | Eng |
| R8 | Ad/CRM platform access approvals delayed | Medium | Medium | Apply early (Phase 8); read-only first | Eng |
| R9 | Prompt injection via crawled pages/answers influences agents | Medium | High | Data/instruction separation, allowlisted tools, per-call permission checks, approvals, injection test suite | Eng |
| R10 | SSRF via user-supplied domains in crawlers/agents | Medium | High | Guarded fetcher (DNS pinning, private-range and metadata blocking, limits); tests | Eng |
| R11 | Postgres analytics performance at scale | Medium | Medium | Partitioning, rollups, read replicas; ClickHouse when justified (ADR 0010) | Eng |
| R12 | Early-version dependencies (Better Auth + Prisma 7, pg-boss 12) have integration issues | Medium | Medium | Integration tests in Phase 1; interfaces allow replacement | Eng |
| R13 | Privacy/compliance (GDPR, consent for tracking) | Medium | High | DPA, consent handling, retention/deletion features, minimal PII | Legal |
| R14 | Competitor monitoring blocked or legally contested | Medium | Medium | robots.txt compliance, rate limits, public pages only, terms review | Legal |

## Testing strategy
- **Unit (Vitest):** business rules, metric calculations, permission matrix, validation schemas, normalizers, usage/cost calculations. Fast, no I/O.
- **Integration (Vitest + real Postgres):** repositories, domain services, auth/session, memberships, job enqueue → execute, provider adapters with fixtures. Tests connect as the **non-bypass `agp_app` role** with migrations applied, so RLS is exercised exactly as in production.
- **Tenant-isolation suite:** for every tenant table/service — cross-tenant read, update, delete and insert-with-foreign-org-ID; queries without context return nothing; transaction-local context does not leak across pooled connections; API returns 404 for other orgs' resources.
- **Provider contract tests:** recorded, sanitized fixtures per adapter (answer engines, CMS, CDN, CRM, ads); normalization snapshot tests; live smoke tests only behind explicit credentials flag, never in default CI.
- **End-to-end (Playwright):** registration, sign-in/out, organization creation, brand/competitor/prompt creation, monitoring results, access restrictions, integration connection flows, approval flows as introduced.
- **Security tests:** cross-tenant reads/writes, unauthorized mutations, invalid organization IDs, expired sessions, privilege escalation (role self-change, admin granting owner), API key permission misuse, malicious uploads (type/size/path traversal), prompt-injection fixtures, SSRF attempts, approval bypass.
- **Load tests (Phase 15):** dashboard queries and ingestion endpoints against NFRs.
- **CI gates (GitHub Actions):** `typecheck`, `lint`, unit + integration (Postgres service) + tenant-isolation, production `build`; e2e on main and pre-release. A phase cannot close with any gate red. Never report a test as passing without running it.
