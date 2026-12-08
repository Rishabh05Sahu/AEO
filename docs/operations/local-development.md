# Local Development

## Prerequisites
- Node.js 24+, pnpm 12 (`corepack enable` or a global install)
- Docker (PostgreSQL 18 runs in Docker Compose)

## First-time setup

```bash
pnpm install
cp .env.example .env          # then set BETTER_AUTH_SECRET (openssl rand -base64 32)
pnpm db:up                    # PostgreSQL on localhost:54329; creates agp_app role + agp_test DB
pnpm db:migrate               # apply migrations as the owner role
```

The init script in `infrastructure/docker/postgres-init/` only runs when the volume is first created. To start from scratch: `docker compose down -v && pnpm db:up && pnpm db:migrate`.

## Using Neon

The project can run on [Neon](https://neon.com) instead of Docker. Verified 2026-11-30 (Postgres 18.7, AWS Singapore): integration suite 43/43, e2e 5/5.

1. Create a Neon project on **Postgres 18**.
2. Create the runtime role **with SQL** as `neondb_owner` (SQL Editor or psql), never through the Console, CLI or API. Roles created there join `neon_superuser`, which has `BYPASSRLS`.
   ```sql
   CREATE ROLE agp_app LOGIN PASSWORD '<long random alphanumeric>' NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
   ```
3. Create a `test` branch from the default branch **after** creating the role (roles are copied), with auto-delete set to **Never**. Integration tests truncate tables, so never point `TEST_*` at the main branch.
4. Fill `.env`:

   | Variable | Role | Host | sslmode |
   | --- | --- | --- | --- |
   | `DATABASE_URL` | `neondb_owner` | main branch, direct | `require` (Prisma migrate) |
   | `DATABASE_APP_URL` | `agp_app` | main branch, `-pooler` | `verify-full` |
   | `TEST_DATABASE_URL` | `neondb_owner` | test branch, direct | `require` |
   | `TEST_DATABASE_APP_URL` | `agp_app` | test branch, `-pooler` | `verify-full` |

5. Run `pnpm db:migrate`, then `pnpm test:integration`. The RLS suite fails if `agp_app` can bypass RLS.

Notes:
- The pooler is PgBouncer in transaction mode. That is compatible because tenant context is transaction-local.
- The integration suite takes about 2 minutes on Neon (network round trips) versus seconds on Docker.
- The free tier suspends idle compute, so the first query after a pause is slower.
- To switch back to Docker, restore the Docker values in `.env` (kept in `.env.local-docker`, gitignored).

## Running

| Process | Command | Notes |
| --- | --- | --- |
| Web app | `pnpm --filter @acknowleg/web dev` | http://localhost:3100 |
| Workers | `pnpm --filter @acknowleg/workers dev` | Consumes all queues (`WORKER_QUEUES=*`). Needed for the AI crawler access check. |
| Both | `pnpm dev` | Turborepo runs every `dev` task. |

Port 3100 avoids clashes with other local projects on 3000. Change it in `apps/web/package.json` and `APP_URL` together.

`STORAGE_LOCAL_DIR` is resolved relative to the process working directory; set an absolute path if web and workers must share stored files.

## Database workflow
- Edit the relevant file in `packages/db/prisma/schema/`.
- `pnpm db:migrate:dev --name <change>` creates and applies a migration (owner role).
- For RLS, grants or partitions, edit the generated SQL or add a migration by hand. Follow the checklist in [tenant-isolation.md](../database/tenant-isolation.md#6-adding-a-tenant-owned-table-checklist).
- `pnpm db:generate` regenerates the Prisma client (Turborepo runs it before typecheck/build/test).

## Quality gates

```bash
pnpm typecheck          # tsc in every package
pnpm lint               # ESLint (type-aware)
pnpm format:check       # Prettier
pnpm test               # unit tests (no database)
pnpm test:integration   # integration + tenant isolation (migrates agp_test first)
pnpm build              # production build
pnpm test:e2e           # Playwright against a fresh production build on port 3101
pnpm check              # typecheck + lint + unit + integration + build
```

E2E notes:
- First run: `pnpm --filter @acknowleg/web exec playwright install chromium`.
- The suite builds the app and runs `next start` on **3101**, so it never uses hot reload and never clashes with `pnpm dev` on 3100. The dev server's hot reload reacts to unrelated file writes and caused flaky runs; never point e2e at it.
- `E2E_EXTERNAL=1` enables the crawler-access spec. It needs the workers running and internet access.
- `E2E_FIXTURE_ENGINE=1` enables the monitoring flow spec. Run the workers with `ANSWER_ENGINE_FIXTURES=1`, and set `ANSWER_ENGINE_FIXTURES=1` for the test command too (the web server inherits it).
- E2E tests use the development database and create uniquely named users. The monitoring spec switches its schedule off again.
- Playwright artifacts go to the OS temp directory (`agp-playwright`, or `PLAYWRIGHT_OUTPUT_DIR`).

## Troubleshooting
- **`DATABASE_APP_URL is not configured`**: `.env` missing, or the process was started outside the repo root without `--env-file`.
- **`permission denied for table …`**: a new table is missing its `GRANT … TO agp_app` in the migration.
- **Queries return no rows**: the code ran outside `withTenant`. This is RLS failing closed, by design.
- **`EADDRINUSE :3100`**: a previous dev server is still running.
