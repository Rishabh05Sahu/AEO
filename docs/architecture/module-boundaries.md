# Module Boundaries

Related: [ADR 0001](../decisions/architecture-decision-records/0001-modular-monolith-and-workers.md), [ADR 0002](../decisions/architecture-decision-records/0002-monorepo-pnpm-turborepo.md).

## 1. Repository layout

```text
apps/
  web/            Next.js 16 App Router — UI, auth, /api/v1
  workers/        pg-boss consumers + cron schedules
  (mcp/)          MCP server — later phase
  (scheduler/)    only if scheduling must deploy separately
packages/
  core/           AppError hierarchy, pino logger, ids, shared types
  db/             Prisma 7 schema (split by domain), migrations, client, withTenant / withUser
  tenancy/        roles, permissions, membership resolution, TenantContext, assertPermission
  jobs/           JobDefinition, JobQueue interface, pg-boss implementation, job_runs repository
  storage/        StorageDriver interface, local FS driver (S3 later)
  domain/         business services per module
infrastructure/   docker/, terraform/ (when deploying)
docs/             product, architecture, database, api, security, operations, decisions
tests/            cross-package integration, tenant-isolation, e2e
```

Packages are created only when they contain real functionality. Planned packages such as `ai`, `answer-engines`, `integrations`, `agents`, `analytics` and `ui` appear when their first feature lands.

## 2. Dependency graph

```mermaid
flowchart TD
  web[apps/web] --> domain
  workers[apps/workers] --> domain
  workers --> jobs
  web --> tenancy
  domain[@acknowleg/domain] --> tenancy[@acknowleg/tenancy]
  domain --> jobs[@acknowleg/jobs]
  domain --> storage[@acknowleg/storage]
  tenancy --> db[@acknowleg/db]
  jobs --> db
  db --> core[@acknowleg/core]
  tenancy --> core
  jobs --> core
  storage --> core
  domain --> core
```

Planned packages slot in below `domain`: `answer-engines`, `ai`, `integrations` → `core`. They depend on no other package except through injected interfaces.

### Import rules

| From | May import | Must not import |
| --- | --- | --- |
| `apps/*` | any `@acknowleg/*` package | another app |
| `@acknowleg/domain` | `tenancy`, `jobs`, `storage`, `db`, `core` | `next`, React, anything in `apps/*` |
| `@acknowleg/tenancy` | `db`, `core` | `domain`, `jobs` |
| `@acknowleg/jobs` | `db`, `core`, `zod`, `pg-boss` | `domain` (handlers are registered by the workers app) |
| `@acknowleg/db` | `core`, Prisma | everything else |
| `@acknowleg/core` | `zod`, `pino` | any `@acknowleg/*` package |

Enforcement: package `dependencies` (pnpm strictness), `exports` maps that expose only intended entry points, and an ESLint `no-restricted-imports` rule for `next/*` inside `packages/`.

## 3. Domain module layout

Each business module inside `packages/domain/src/<module>/` has the same shape:

```text
packages/domain/src/brands/
  brand.schema.ts        Zod input schemas (shared by forms, API, jobs)
  brand.types.ts         DTOs returned to callers
  brand.repository.ts    Prisma access; receives a tenant transaction client
  brand.service.ts       business rules, permission checks, audit, events
  brand.service.test.ts  unit/integration tests
  index.ts               public surface (service functions + schemas + types)
```

Rules:
1. **Services own business rules.** They take a `TenantContext` and call `assertPermission` first.
2. **Repositories own data access.** They contain only Prisma calls and never run outside `withTenant` / `withUser`.
3. **Callers import only from `index.ts`.** Repositories are internal.
4. **No cross-module table access.** `visibility` reads competitors through the `competitors` service, not through its repository or table. A cross-module query that is genuinely needed for analytics belongs in a read model owned by the consuming module.
5. **Cross-module side effects go through domain events.** Example: `brand.created` triggers prompt suggestions.

## 4. Domain events

- Events are typed (`{ type, version, orgId, occurredAt, payload }`) and Zod-validated.
- **Phase 1:** none are needed yet. Services call other services directly when synchronous consistency is required.
- **Planned:** a transactional **outbox** table (`domain_events`). Services write the event in the same transaction as the state change, and a relay publishes it to pg-boss queues (later EventBridge). Consumers must be idempotent.

## 5. Web app layout (`apps/web/src`)

```text
app/
  (auth)/sign-in, sign-up
  (dashboard)/o/[orgSlug]/...      org-scoped pages
  api/auth/[...all]                Better Auth handler
  api/v1/orgs/[orgId]/...          versioned REST API
modules/<module>/
  components/                      module UI (≤ ~150 lines each)
  actions/                         server actions — thin, call @acknowleg/domain
  queries/                         server-side data loaders for pages
shared/
  components/ui/                   shadcn/ui primitives
  components/                      genuinely reused patterns (data table, empty state, metric card…)
  layouts/                         dashboard shell, sidebar, org switcher
server/
  auth/                            Better Auth instance, requireUser()
  tenant.ts                        requireTenant(orgSlug)
  http/                            route-handler wrapper: request id, error mapping, envelope
```

Rules:
- Pages are Server Components that call `queries/*` → domain services. They contain no Prisma calls.
- Client components receive DTOs and call server actions or API routes. They never import `@acknowleg/db`.
- Hiding a button is UX, not authorization. Every action re-checks permissions in the service.

## 6. Workers layout (`apps/workers/src`)

```text
main.ts               bootstraps queue, registers handlers for WORKER_QUEUES
handlers/<queue>.ts   one handler per job definition: validate → withTenant → domain service
schedules.ts          cron registrations
```

Handlers are adapters. Business logic stays in `@acknowleg/domain` so the web app and workers share it.
