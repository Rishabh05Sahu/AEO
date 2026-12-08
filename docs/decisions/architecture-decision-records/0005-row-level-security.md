# ADR 0005 — Tenant isolation via PostgreSQL RLS with transaction-local context

**Status:** Accepted · 2026-11-29

## Decision
Defence in depth, three layers:
1. **Application authorization** — the server resolves the session user, verifies membership of the requested organization and resolves permissions. Client-supplied organization IDs are never trusted.
2. **Explicit scoping** — repositories include `organizationId` in every query.
3. **PostgreSQL RLS** — on every customer-owned table, with `FORCE ROW LEVEL SECURITY` and policies on `current_setting('app.org_id', true)`.

The runtime connects as `agp_app` (`NOSUPERUSER NOBYPASSRLS`, not the table owner). Migrations run as the owner role.
Tenant context is set with `set_config('app.org_id', $1, true)`. The setting is **transaction-local**, issued inside `withTenant(ctx, fn)`, so it is discarded at COMMIT or ROLLBACK and cannot leak to the next user of a pooled connection. Queries outside `withTenant` see zero tenant rows (fail closed).

Pre-tenant lookups (list my organizations, resolve a membership) use `withUser(userId, fn)`, which sets `app.user_id`; the policies on memberships and organizations allow a user to see only their own memberships and the organizations they belong to.

## Alternatives
- Schema-per-tenant / database-per-tenant: strong isolation, poor fit for agencies with hundreds of client organizations and cross-org reporting; migration fan-out.
- Application-level filtering only: one missed `where` clause leaks data.
- Session-level `SET`: leaks across pooled connections. Rejected.

## Consequences
Every tenant query runs inside a transaction (small overhead). PgBouncer/RDS Proxy must run in transaction mode, which is compatible with transaction-local settings.
Tenant-isolation tests run against a real database as `agp_app`.
