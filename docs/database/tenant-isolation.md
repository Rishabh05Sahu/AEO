# Tenant Isolation

How customer data is kept inside its organization. Decision record: [ADR 0005](../decisions/architecture-decision-records/0005-row-level-security.md).

## 1. Layers

| Layer | Where | What it guarantees |
| --- | --- | --- |
| Authentication | `apps/web/src/server/session.ts`, `server/api/handler.ts` | A verified Better Auth session (DB-backed, HTTP-only cookie). |
| Membership resolution | `packages/tenancy/src/context.ts` | `TenantContext` is built only from the session user plus a membership row read from the database. Client-supplied organization ids/slugs are only *lookup keys*. Non-members get `NOT_FOUND`. |
| Permission checks | `assertPermission(ctx, "brand:write")` in every domain service | Role → permission mapping in `packages/tenancy/src/permissions.ts`. |
| Explicit scoping | Repositories (`*.repository.ts`) | Every query filters by `organizationId`. |
| Row-Level Security | `packages/db/prisma/migrations/*_rls/migration.sql` | PostgreSQL rejects or hides rows outside the transaction's tenant, even if the layers above have a bug. |

## 2. Database roles

| Role | Used by | Properties |
| --- | --- | --- |
| Owner (`agp_owner` locally; `neondb_owner` on Neon; RDS master or a migration role in AWS) | `prisma migrate` only | Owns tables. Need not be a superuser: migrations use plain grants, never `AUTHORIZATION <role>`. |
| `agp_app` | Web app, workers (`DATABASE_APP_URL`) | `NOSUPERUSER NOBYPASSRLS`, not a table owner, explicit grants per table. `audit_logs`: `SELECT, INSERT` only. |

On managed Postgres, create `agp_app` with SQL so it does not inherit provider admin roles (Neon's `neon_superuser` has `BYPASSRLS`).

Every tenant table has `ENABLE` **and** `FORCE ROW LEVEL SECURITY`.

## 3. Tenant context

```ts
await withTenant(ctx.organizationId, (tx) => tx.brand.findMany(...));
```

`withTenant` (in `packages/db/src/context.ts`) opens an interactive transaction and runs
`SELECT set_config('app.org_id', $1, true)` first. `is_local = true` scopes the setting to the transaction, so it disappears at `COMMIT`/`ROLLBACK` and **cannot leak to the next borrower of a pooled connection**. This is also compatible with PgBouncer/RDS Proxy in transaction mode.

`withUser(userId, fn)` sets only `app.user_id`. It is used before a tenant is chosen (listing "my organizations", resolving a membership). Policies let a user see only their own memberships and the organizations they belong to.

Outside these helpers, `app.org_id` is unset, `app_current_org_id()` returns `NULL`, and every policy evaluates to false: **queries fail closed** and return zero rows.

Identifiers are validated as UUIDs before reaching `set_config`.

## 4. Policies (Phase 1)

| Table | Read | Write |
| --- | --- | --- |
| `organizations` | `id = app.org_id` OR member of it (`app.user_id`) | `id = app.org_id` |
| `memberships` | `organization_id = app.org_id` OR `user_id = app.user_id` | `organization_id = app.org_id` |
| `brands`, `job_runs`, `audit_logs` | `organization_id = app.org_id` | same (`WITH CHECK`) |
| `users`, `sessions`, `accounts`, `verifications` | No RLS (identity; accessed only through Better Auth and narrow selects) | — |
| `pgboss.*` | No RLS. Holds only `{ jobRunId, organizationId }`; job inputs stay in `job_runs` | — |
| `answer_changes`, `usage_events`, `audit_logs` | Tenant policy | Tenant policy; INSERT only for the app (derived or append-only evidence) |
| `notifications` | Tenant **and** recipient: `user_id = app.user_id` (set by `withTenantUser`) | INSERT: tenant (the worker notifies members); UPDATE: recipient only; no DELETE |
| `notification_preferences` | Tenant (the worker reads all members' choices; no customer data) | INSERT/UPDATE: owner only (`user_id = app.user_id`); no DELETE |
| `prompt_suggestions` | Tenant policy | Tenant policy; INSERT/UPDATE only (reviewed suggestions are kept so they are never proposed again); no DELETE |
| `answer_sentiments` | Tenant policy | Tenant policy; INSERT only (model-estimated evidence is never edited) |
| `prompt_topics` | Tenant policy | Tenant policy; full CRUD (topics are merged, emptied and removed) |
| `prompt_embeddings` | Tenant policy | Tenant policy; full CRUD (cache, replaced when a prompt changes) |
| `competitor_pages` | Tenant policy, **plus** SELECT-only for the scheduler context | Tenant CRUD (removal only while no change is recorded) |
| `competitor_page_snapshots`, `competitor_page_changes` | Tenant policy | Tenant policy; INSERT only (evidence) |
| `pricing_extractions` | Tenant policy | Tenant policy; INSERT/UPDATE (a failed extraction can be retried) |
| `pricing_plans`, `pricing_changes` | Tenant policy | Tenant policy; INSERT only (evidence) |
| `answer_entity_scans` | Tenant policy | Tenant policy; INSERT/UPDATE (failed scans are retried) |
| `answer_entities` | Tenant policy | Tenant policy; INSERT only (evidence) |
| `competitor_suggestions` | Tenant policy | Tenant policy; INSERT/UPDATE (track or dismiss decisions) |
| `fact_extractions` | Tenant policy | Tenant policy; INSERT/UPDATE (failed extractions are retried) |
| `page_facts`, `fact_changes` | Tenant policy | Tenant policy; INSERT only (evidence) |
| `feature_embeddings`, `feature_groups`, `feature_group_members` | Tenant policy | Tenant policy; full CRUD (cache and recomputed comparison) |
| `battlecards` | Tenant policy | Tenant policy; INSERT only (history of generated, verified cards) |
| `log_imports` | Tenant policy | Tenant CRUD (an upload can be deleted with its aggregates) |
| `crawler_days`, `crawler_paths`, `ai_referrals` | Tenant policy | Tenant policy; INSERT only (aggregates; removed through their upload) |
| `tracking_sites` | Tenant policy + key policy (SELECT only, the one site whose public key is in `app.tracking_key`) | Tenant CRUD; collect endpoint reads its own site |
| `tracked_visitors`, `tracked_sessions` | Tenant policy | Written by the collect endpoint in the site's tenant context |
| `leads` | Tenant policy | Written by the public form endpoint in the site's tenant context; contact details stay in the organization |
| `assistant_conversations` | Tenant policy | Written by the public assistant endpoint in the site's tenant context |
| `ad_platform_connections` | Tenant policy; scheduler read; Meta page webhook read (`app.meta_page`) | Tokens encrypted; the webhook context sees only the connection of the named page and cannot write |
| `crm_imports`, `revenue_contacts`, `revenue_deals`, `attribution_facts` | Tenant policy | Admin imports; attribution job replaces facts |
| `crm_connections` | Tenant policy | Admin connects HubSpot; encrypted token bundle; sync job reads it in the tenant context |
| `product_mentions` | Tenant policy | Written by the prompt-run handler and the rescan job; deleted with the answer or product |
| `api_keys` | Tenant policy + key-hash policy (SELECT only, the one key whose sha256 is in `app.api_key_hash`) | Admins manage keys; requests resolve a key by hash, then act in the creator's tenant context |
| `webhook_endpoints` | Tenant policy | Admins manage; secret encrypted; never visible to the dispatcher |
| `webhook_deliveries` | Tenant policy + scheduler policy (SELECT only: due deliveries for the dispatcher) | Outbox rows written with the event; sent in the tenant context |
| `idempotency_records` | Tenant policy | Claimed before a POST runs; 24-hour replay |
| `billing_accounts` | Tenant policy | Owners only; plan set from verified Paddle data (webhook with matching customer and organization, or sync) |
| `billing_events` | Tenant policy | Processed provider event ids, once per organization |
| `catalog_products` | Tenant policy + Shopify webhook policy (read/delete only, that shop only) | Tenant CRUD; erased on shop/redact |
| `cms_connections` (Shopify webhook) | Extra policy in `app.shopify_shop` context: that shop's Shopify rows only | Disconnect on app/uninstalled |
| `ad_accounts` | Tenant policy | Tenant CRUD |
| `ad_imports` | Tenant policy | Tenant CRUD (provenance of every report) |
| `ad_campaign_days` | Tenant policy | Tenant CRUD; replaced by newer imports of the same day |
| `ad_change_requests` | Tenant policy | Tenant CRUD; conditional status transitions |
| `skills` | Tenant policy | Tenant CRUD (archived, never deleted) |
| `skill_versions` | Tenant policy | INSERT/SELECT/DELETE; immutable |
| `sheets` | Tenant policy | Tenant CRUD |
| `sheet_columns` | Tenant policy | Tenant CRUD |
| `sheet_rows` | Tenant policy | Tenant CRUD |
| `sheet_cells` | Tenant policy | Tenant CRUD (per-row status and provenance) |
| `sheet_runs` | Tenant policy | Tenant CRUD |
| `workflows` | Tenant policy + scheduler SELECT | Tenant CRUD; the dispatcher reads due ids in scheduler context |
| `workflow_versions` | Tenant policy | INSERT/SELECT/DELETE; immutable |
| `workflow_runs` | Tenant policy | Tenant CRUD; row-locked while claiming a step |
| `workflow_steps` | Tenant policy | INSERT/UPDATE (status, output) |
| `approval_requests` | Tenant policy | Tenant CRUD |
| `analyst_conversations` | Tenant **and user** policy (owner only) | Private to the member; worker answers in user context |
| `analyst_messages` | Tenant **and user** policy (owner only) | INSERT/UPDATE; stores the tool results each answer used |
| `opportunities` | Tenant policy | Tenant CRUD (deduplicated by brand, type, key) |
| `projects` | Tenant policy | Tenant CRUD |
| `project_tasks` | Tenant policy | Tenant CRUD; assignees must be members |
| `project_metrics` | Tenant policy | INSERT/SELECT/DELETE; baselines are never edited |
| `project_comments` | Tenant policy | Tenant CRUD |
| `project_activities` | Tenant policy | INSERT/SELECT only |
| `content_documents` | Tenant policy | Tenant CRUD (deleted only if never published) |
| `content_versions` | Tenant policy | Tenant policy; INSERT only (immutable), deleted with the document |
| `content_reviews` | Tenant policy | Tenant CRUD |
| `cms_connections` | Tenant policy | Tenant policy; INSERT/UPDATE; secret encrypted and bound to the organization; disconnected, never deleted |
| `content_publications` | Tenant policy | Tenant CRUD (records every publish attempt) |
| `brand_claims` | Tenant policy | Tenant CRUD (deleted only before any check; otherwise retired) |
| `claim_checks` | Tenant policy | Tenant policy; INSERT/UPDATE (failed checks are retried) |
| `claim_findings` | Tenant policy | Tenant policy; INSERT only (evidence) |
| `fact_issues` | Tenant policy | Tenant policy; INSERT/UPDATE (occurrences, status); never deleted |
| `website_pages` | Tenant policy | Tenant policy; INSERT/UPDATE (bulk upsert per inventory run); no DELETE (removed only with the brand) |
| `monitoring_schedules` | Tenant policy, **plus** SELECT-only for the scheduler context (`app.scheduler = 'on'`, set by `withScheduler`) | Tenant only |
| `inventory_schedules` | Same as `monitoring_schedules`: tenant policy plus scheduler-context SELECT | Tenant only; INSERT/UPDATE (turned off, never deleted) |

**Scheduler context.** The monitoring dispatcher (a cron system job in the workers) must find due schedules across organizations. `withScheduler` sets the transaction-local `app.scheduler` flag. The only extra policy it unlocks is reading `monitoring_schedules` and `inventory_schedules` rows: organization id, brand id and timing, no customer content. It sees zero rows in every other table and cannot update schedules. Each due schedule is then claimed and processed inside `withTenant` for its own organization. Tests: `tests/integration/scheduling.test.ts`, `tests/integration/inventory-schedule.test.ts`.

Creating an organization: the id is generated first (`SELECT uuidv7()`), then the organization and its owner membership are inserted inside `withTenant(newId)`, which satisfies the `WITH CHECK` policies.

**Invite-token context.** Someone holding an invitation link is not yet a member. `withInviteToken(sha256(token))` sets the transaction-local `app.invite_token_hash`, and the only extra policy reads the **single** `invitations` row with that hash. The raw token is never stored or sent to the database. After the server checks status, expiry and the email match, the membership is created inside `withTenant` for the invitation's organization, using a conditional update that makes the link single-use. The app role has no DELETE on `invitations`: they are revoked, never removed. Tests: `tests/integration/invitations.test.ts`.

## 5. Workers

Workers receive `{ jobRunId, organizationId }`, set by the server when the job was enqueued after authorization. The runtime loads the run with `withTenant(organizationId)`; an envelope naming the wrong organization cannot see the run, so the handler never executes (covered by a test).

## 6. Adding a tenant-owned table (checklist)

1. `organization_id uuid NOT NULL` + FK to `organizations(id) ON DELETE CASCADE` + index starting with `organization_id`.
2. In the migration: `ENABLE` + `FORCE ROW LEVEL SECURITY`, a policy on `app_current_org_id()`, and an explicit `GRANT` to `agp_app` (missing grants fail loudly).
3. Access it only via a repository that receives the `Tx` from `withTenant`.
4. Add the table to `TABLES` in `packages/db/src/testing/index.ts` and add cross-tenant cases to `tests/tenant-isolation/`.

## 7. Tests

`tests/tenant-isolation/rls.test.ts` runs against a real PostgreSQL as `agp_app`:
no-context reads return nothing; cross-tenant read/update/delete/insert/move are blocked; context does not leak across 25 pooled transactions; malformed ids are rejected; `withUser` sees only own memberships; audit logs are append-only.
`tests/integration/*.test.ts` cover the service layer (permissions, NOT_FOUND for foreign ids). `apps/web/e2e/access-control.spec.ts` covers the UI and REST API.
