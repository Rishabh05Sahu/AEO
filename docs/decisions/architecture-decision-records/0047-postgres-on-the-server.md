# ADR 0047 — Production Postgres on the application server

**Status:** Accepted · 2026-12-10 · Supersedes the Neon part of ADR 0036

## Context
Production used Neon (free plan, Singapore). On 2026-12-10 Neon refused every query with "exceeded the quota": the job worker (pg-boss) polls the database every few seconds, so the compute never suspends and uses ~730 hours a month, far above the free allowance. The site was down. Neon in Singapore also added cross-region latency to every request from the Mumbai server.

## Decision
- Run **Postgres 18 as a compose service on the application server** (`postgres`, volume `pgdata`), reachable only on the compose network, never published.
- Roles as before (ADR 0005): `agp_owner` runs migrations; `agp_app` (NOBYPASSRLS, owns nothing) is the runtime role, created on first start by `postgres-init/01-roles.sh`. Both passwords are generated on the host by `use-local-postgres.sh` into `/opt/agp/postgres.env` (mode 600) and never printed.
- `use-local-postgres.sh` switches `DATABASE_URL` / `DATABASE_APP_URL` once, keeping the Neon values as `NEON_DATABASE_URL` / `NEON_DATABASE_APP_URL` for a later data import, and backs up the previous env file.
- **Backups:** a daily `pg_dump -Fc` at 02:30 UTC into `/opt/agp/backups` (14 kept), plus the daily EBS snapshot of the disk.

## Consequences
- No quota, no extra bill, lower latency. The server now holds the data: its disk snapshots and the dumps are the recovery path (copying dumps off the server is a follow-up).
- The database restarts with the server; `web` and `worker` wait for it to be healthy.
- The data in Neon (test and demo accounts) is not in the new database until it is imported, which needs Neon to accept connections again (monthly reset or a short upgrade).
