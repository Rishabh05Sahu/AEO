# Acknowleg

Multi-tenant SaaS for AI search intelligence and AI marketing execution: how brands appear in AI answer engines, why competitors are recommended, which sources and crawlers matter, and which actions grow pipeline. Initial market: B2B SaaS companies.

**Status:** Phase 1 (foundation) is complete and verified. Phase 2 (first visibility vertical slice) is next. See [docs/project-status.md](docs/project-status.md).

## What works today

- Email/password sign-up and sign-in (database sessions)
- Organizations, membership roles (owner/admin/member/viewer), organization switcher
- Brands: create, edit, delete, normalized domains
- PostgreSQL Row-Level Security on every tenant table, verified by a database-backed isolation suite
- Background jobs (pg-boss + workers app) with idempotency, retries, progress and status tracking
- **AI crawler access check:** fetches a brand's robots.txt from a worker over SSRF-safe networking, stores the raw file and evaluates 16 AI crawler tokens (RFC 9309)
- Append-only audit log; versioned REST API (`/api/v1`) with a consistent envelope and request IDs

## Repository layout

```text
apps/
  web/          Next.js 16 app: UI, auth, server actions, /api/v1 route handlers
  workers/      Background job consumers (pg-boss)
packages/
  core/         Errors, logger, ids
  db/           Prisma 7 schema (per domain), migrations incl. RLS, tenant transaction helpers
  tenancy/      Roles, permissions, tenant context resolution
  domain/       Business modules: organizations, members, brands, audit, crawler-access
  jobs/         Job definitions, JobQueue interface, pg-boss implementation, runtime
  storage/      Object storage interface + local driver
  http/         SSRF-safe outbound fetch
tests/          Integration and tenant-isolation suites (real PostgreSQL)
docs/           Product, architecture, database, API, security, operations, ADRs
infrastructure/ Local Docker init scripts (Terraform arrives with AWS deployment)
```

## Quick start

```bash
pnpm install
cp .env.example .env     # set BETTER_AUTH_SECRET
pnpm db:up && pnpm db:migrate
pnpm dev                 # web on http://localhost:3100 + workers
```

Full guide: [docs/operations/local-development.md](docs/operations/local-development.md).

## Documentation map

- Product: [vision](docs/product/product-vision.md) · [master PRD](docs/product/master-prd.md) · [feature inventory](docs/product/feature-inventory.md) · [roadmap](docs/product/roadmap.md) · [user journeys](docs/product/user-journeys.md)
- Architecture: [system](docs/architecture/system-architecture.md) · [module boundaries](docs/architecture/module-boundaries.md) · [queues](docs/architecture/queue-architecture.md) · [integrations](docs/architecture/integration-architecture.md) · [deployment](docs/architecture/deployment-architecture.md)
- Data: [database design](docs/database/database-design.md) · [ERD](docs/database/entity-relationships.md) · [tenant isolation](docs/database/tenant-isolation.md) · [retention](docs/database/data-retention.md)
- Security: [model](docs/security/security-model.md) · [authorization](docs/security/authorization.md) · [threat model](docs/security/threat-model.md)
- Decisions: [ADRs](docs/decisions/architecture-decision-records/README.md)

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md).
