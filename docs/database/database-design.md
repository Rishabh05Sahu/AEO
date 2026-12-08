# Database Design

Related: [ADR 0004](../decisions/architecture-decision-records/0004-postgres-prisma-7.md), [ADR 0005](../decisions/architecture-decision-records/0005-row-level-security.md), [tenant-isolation.md](tenant-isolation.md), [entity-relationships.md](entity-relationships.md), [data-retention.md](data-retention.md).

## 1. Conventions

| Topic | Convention |
| --- | --- |
| Engine | PostgreSQL 18 |
| Primary keys | `id uuid` UUIDv7 (`@default(uuid(7)) @db.Uuid`). Time-ordered, so there are no hot random index pages and IDs are globally unique for exports and merges |
| Naming | Prisma models in PascalCase, mapped to **snake_case plural** tables (`@@map("brands")`) and snake_case columns (`@map("organization_id")`) |
| Timestamps | `created_at timestamptz default now()`, `updated_at timestamptz` (`@updatedAt`). Always UTC |
| Tenant key | `organization_id uuid not null` on **every** customer-owned table, with an FK to `organizations(id)` and RLS (see below) |
| Enums | Postgres enums only for small, stable sets (e.g. `membership_role`). Evolving sets use `text` plus a Zod enum or a check constraint |
| JSON | `jsonb` only for provider-specific or genuinely schemaless data, validated by Zod before writing |
| Money | `numeric(18,6)` with a separate ISO-4217 `currency` column. Never floats |
| Slugs / natural keys | Unique per tenant: `@@unique([organizationId, slug])` |
| Booleans | Positive names (`is_active`), `not null default` |

Better Auth tables (`user`, `session`, `account`, `verification`) keep the names that Better Auth expects. They are identity data, not tenant data, and have no RLS.

### Indexes
- Every FK column used in joins gets an index. Every tenant table has `(organization_id, …)` as the **leading** column of its main access indexes.
- Time-series tables use `(organization_id, occurred_at desc)` plus BRIN on `occurred_at` for large partitions.
- Partial indexes for hot subsets (e.g. `where status in ('queued','running')` on `job_runs`).
- An index is added for a measured query pattern, not speculatively.

### Foreign keys and deletion
| Relationship | `onDelete` |
| --- | --- |
| Child owned by the organization (brands, job_runs, …) → `organizations` | `Cascade`. Organization deletion is a deliberate, audited, delayed operation ([retention](data-retention.md)) |
| Membership → user | `Cascade` |
| Evidence rows → their parent snapshot | `Cascade` |
| Reference to a user as actor (`created_by_user_id`) | `SetNull`, so history survives user deletion |
| Analytics facts → dimension rows (prompt, competitor) | `Restrict` or soft-delete the dimension, so history stays explainable |

### Soft delete
- Default is **hard delete** for simple configuration rows.
- Use `archived_at timestamptz` (soft delete) for dimensions referenced by historical analytics (prompts, competitors, brands, pages). Archived rows are hidden from active lists but remain joinable.
- Soft-deleted rows are still covered by retention and erasure jobs.

## 2. Schema file organisation

Prisma 7 multi-file schema in `packages/db/prisma/schema/`:

```text
base.prisma         generator + datasource
identity.prisma     users, sessions, accounts, verifications (Better Auth)
tenancy.prisma      organizations, memberships (+ later teams, invitations, agency links)
workspace.prisma    brands (+ later projects, folders, domains)
platform.prisma     job_runs, audit_logs (+ later notifications, usage_events, api_keys)
# later: intelligence.prisma, website.prisma, knowledge.prisma, content.prisma,
#        automation.prisma, advertising.prisma, revenue.prisma
```

Each file maps to one domain module. Cross-file relations are allowed, but each table has exactly one owning module.

## 3. Raw vs normalized data

| Layer | Storage | Example |
| --- | --- | --- |
| Raw | Object storage (S3), referenced by `raw_ref` | Full provider JSON, page HTML, log batches |
| Normalized | Postgres OLTP tables | `answer_snapshots`, `brand_mentions`, `citations`, `pages` |
| Aggregated | Postgres rollup tables (later ClickHouse) | `visibility_daily`, `crawler_daily` |

- Frequently queried rows never contain large payloads. A response body over ~8 KB goes to object storage.
- Normalizers are **versioned** (`normalizer_version`), so data can be re-derived from raw payloads after a logic change.

## 4. High-volume tables and partitioning

Candidates: `answer_snapshots`, `brand_mentions`, `citations`, `crawler_events`, `attribution_events`, `usage_events`, `audit_logs`, `ad_metrics`.

- **Declarative range partitioning by month** (crawler events by day or week once volume warrants it), created in raw SQL migrations. Prisma treats the parent table as a normal model.
- Partition maintenance (create ahead, detach and drop by retention) runs as a scheduled job, or via `pg_partman` if it is available on RDS.
- The partition key (`occurred_at` / `captured_at`) is part of the primary key: `(id, captured_at)`.
- RLS policies apply to the parent and are inherited by partitions.
- Rollup tables serve dashboards. Raw partitions are queried for drill-down evidence only.

## 5. Transactions

- Every tenant operation runs in a transaction (`withTenant`). A multi-record operation (create organization + owner membership + audit) runs in **one** transaction.
- Keep transactions short: no external HTTP calls inside them. Fetch first, then write.
- Use `SELECT … FOR UPDATE` or advisory locks for invariants that span rows (e.g. "at least one owner").

## 6. Migrations

- Generated by `prisma migrate dev`, committed under `packages/db/prisma/migrations`, applied with `prisma migrate deploy` as the owner role.
- Hand-written SQL in the same migration for: RLS `ENABLE/FORCE`, policies, grants to `agp_app`, partitions, partial or BRIN indexes, and check constraints.
- **Every new tenant table migration must**: enable and force RLS, create its policy, grant DML to `agp_app`, and add a tenant-isolation test.
- **Expand/contract** for breaking changes:
  1. Expand: add the new column or table (nullable / with default) and dual-write.
  2. Backfill in batches (job).
  3. Switch reads.
  4. Contract: drop the old column in a later release.
- Destructive changes (drop or rename a column or table, change a type with data loss) require a written migration plan in the PR and a backup checkpoint.
- Never edit a migration that has already been applied in a shared environment.
