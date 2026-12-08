# System Architecture

Status: Phase 1 (foundation). Authoritative decisions live in [ADRs](../decisions/architecture-decision-records/README.md).

## 1. Principles

1. **Modular monolith + workers** ([ADR 0001](../decisions/architecture-decision-records/0001-modular-monolith-and-workers.md)). One domain layer, two runtimes: interactive web and background workers.
2. **Tenant safety first** ([ADR 0005](../decisions/architecture-decision-records/0005-row-level-security.md)). Every customer-owned row belongs to an organization and is protected by RLS.
3. **Evidence over assertion.** Every metric traces back to stored source evidence: answer snapshots, citations, crawler events. The collection method is recorded with it ([ADR 0009](../decisions/architecture-decision-records/0009-answer-engine-adapters.md)).
4. **Adopt infrastructure on evidence** ([ADR 0010](../decisions/architecture-decision-records/0010-defer-redis-clickhouse-temporal.md)). Interfaces exist up front; heavier backends are added only when load justifies them.
5. **Provider adapters everywhere.** Every external system sits behind a replaceable adapter.

## 2. System context

```mermaid
flowchart LR
  user[Marketing / growth team] -->|browser| platform[Acknowleg]
  agency[Agency operator] -->|browser| platform
  apiClient[Customer systems<br/>REST API / MCP - later] --> platform
  platform -->|prompts| engines[AI answer engines<br/>OpenAI, Perplexity, Gemini, Anthropic, ...]
  platform -->|crawl| sites[Customer + competitor websites]
  platform -->|logs| cdn[CDN / hosting<br/>Cloudflare, Fastly, Vercel, AWS]
  platform -->|sync| biz[GA4, GSC, HubSpot,<br/>Salesforce, Ads platforms]
  platform -->|publish| cms[CMS<br/>WordPress, Webflow, ...]
  platform -->|notify| collab[Slack, email]
```

## 3. Containers

```mermaid
flowchart TB
  subgraph Clients
    B[Browser]
    A[API / MCP clients - later]
  end

  subgraph App["apps/web (Next.js 16)"]
    UI[Server Components + UI]
    RH[Route handlers /api/v1]
    AUTH[Better Auth]
  end

  subgraph Workers["apps/workers (Node + tsx)"]
    W1[monitoring / answer capture]
    W2[crawl / log ingestion]
    W3[analysis / content / agents]
    CRON[pg-boss cron schedules]
  end

  subgraph Shared["packages/* (shared domain)"]
    DOM[@acknowleg/domain]
    TEN[@acknowleg/tenancy]
    JOBS[@acknowleg/jobs]
    STO[@acknowleg/storage]
    DB[@acknowleg/db]
  end

  PG[(PostgreSQL 18<br/>OLTP + pg-boss queues)]
  OBJ[(Object storage<br/>local FS → S3)]

  subgraph Later["Adopted when justified"]
    REDIS[(Redis)]
    SQS[[SQS / EventBridge]]
    CH[(ClickHouse)]
    WF[[Durable workflow engine]]
  end

  B --> UI
  B --> RH
  A -.-> RH
  UI --> DOM
  RH --> DOM
  Workers --> DOM
  DOM --> TEN --> DB
  DOM --> JOBS --> DB
  DOM --> STO --> OBJ
  DB --> PG
  JOBS -.-> SQS
  DOM -.-> CH
  W3 -.-> WF
  RH -.-> REDIS
```

| Container | Responsibility | Scales by |
| --- | --- | --- |
| `apps/web` | Auth, workspace selection, dashboards, application APIs, job creation and status reads | Request concurrency (ECS tasks behind ALB) |
| `apps/workers` | Prompt monitoring, crawling, log ingestion, AI analysis, embeddings, content generation, reports, integration sync, agent execution, usage aggregation | Queue depth; split into ECS services by `WORKER_QUEUES` |
| PostgreSQL | System of record, RLS-enforced tenancy, pg-boss queue tables | Vertical, then read replicas and partitioning |
| Object storage | Raw provider payloads, page snapshots, documents, exports | Unbounded |

The scheduler runs inside the workers process as pg-boss cron jobs. A separate `apps/scheduler` is created only if scheduling needs independent deployment.

## 4. Request flow (interactive)

```mermaid
sequenceDiagram
  participant B as Browser
  participant W as Next.js (server)
  participant T as @acknowleg/tenancy
  participant D as @acknowleg/domain service
  participant P as PostgreSQL (agp_app)

  B->>W: GET /o/acme/brands (session cookie)
  W->>W: Better Auth: resolve session → userId
  W->>T: resolveTenant(userId, orgSlug)
  T->>P: withUser(userId): membership lookup (RLS: own memberships)
  T-->>W: TenantContext {orgId, userId, role, permissions}
  W->>D: brands.list(ctx)
  D->>D: assertPermission(ctx, "brand:read")
  D->>P: withTenant(ctx): BEGIN; set_config('app.org_id', orgId, true); SELECT ...; COMMIT
  P-->>D: rows (RLS-filtered)
  D-->>W: DTOs
  W-->>B: rendered page
```

Rules:
- The organization in the URL is a **hint**. Authority comes from the membership lookup.
- Route handlers and server actions stay thin: parse → validate (Zod) → call service → map result/error.
- Long work is never done in-request. The handler enqueues a job and returns `202` with a `job_run` id.

## 5. Background flow

```mermaid
sequenceDiagram
  participant W as Web / cron
  participant J as @acknowleg/jobs
  participant Q as pg-boss (Postgres)
  participant K as Worker
  participant X as External provider
  participant S as Object storage
  participant P as PostgreSQL

  W->>J: enqueue(def, payload, {orgId, idempotencyKey})
  J->>P: INSERT job_runs (queued)
  J->>Q: send(queue, payload, singletonKey)
  K->>Q: fetch
  K->>K: validate payload (Zod), load TenantContext
  K->>P: job_runs → running
  K->>X: adapter call (rate-limited, timeout)
  K->>S: store raw payload
  K->>P: withTenant: normalized rows + metrics
  K->>P: job_runs → succeeded / failed (+ usage_events)
```

## 6. Shared intelligence graph

The graph is a **data model**, not a separate database. It is a set of normalized, tenant-scoped tables linked by foreign keys and stable identifiers, so analytics and the AI Growth Analyst can follow causal chains:

```mermaid
flowchart LR
  PR[Buyer prompt] --> AS[Answer snapshot]
  AS --> MEN[Brand / competitor mentions]
  AS --> CIT[Citations]
  CIT --> PG[Pages / domains]
  PG --> CR[Crawler events]
  PG --> TR[Website traffic / referrals]
  TR --> LD[Leads]
  LD --> OP[Opportunities / pipeline]
  OP --> REV[Revenue]
  MEN --> CMP[Competitors / products / claims]
  PG --> CNT[Content documents]
  CNT --> EXP[Experiments]
  REV --> ACT[Recommended actions / opportunities]
  CIT --> ACT
```

Design rules:
- Each edge is backed by evidence rows with a timestamp, source and collection method.
- **Crawler visits, indexing, citations and recommendations are distinct facts.** None is inferred from another.
- Attribution edges carry their type: `direct`, `assisted` or `influenced`.
- Postgres serves the graph first. Graph traversal queries use recursive CTEs or precomputed rollups. A graph database is not planned; it would be reconsidered only if traversal depth or volume demands it.

## 7. Cross-cutting concerns

| Concern | Approach |
| --- | --- |
| Validation | Zod at every boundary (HTTP, job payload, provider response, model output) |
| Errors | `AppError` hierarchy in `@acknowleg/core`, mapped centrally to HTTP / job status |
| Logging | pino JSON logs with `requestId`, `orgId`, `userId`, `jobId` bindings; no secrets or payload bodies |
| Usage & cost | Every costly operation writes a `usage_events` row attributed to an organization |
| Entitlements | Configurable plan limits read from the DB, never hard-coded |
| Time | UTC everywhere; `timestamptz` columns |

## 8. Evolution triggers

| Trigger | Change |
| --- | --- |
| More than one web instance needs shared rate limits or caches | Add ElastiCache Redis behind the existing interfaces |
| Queue throughput or isolation needs exceed Postgres | `SqsJobQueue` implementation; handlers unchanged |
| Analytical queries over snapshots or crawler events miss SLOs | Stream events to ClickHouse; keep Postgres as the source of truth |
| Agent Builder needs pause/resume, approvals, long step histories | Adopt a durable workflow engine (Temporal / Step Functions) |
| One module dominates load or team ownership | Extract it along its existing service boundary |
