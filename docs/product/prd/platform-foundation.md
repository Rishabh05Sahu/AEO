# Platform Foundation (PLT)

## 1. Purpose
Cross-cutting capabilities every module depends on: identity, tenancy, authorization, workspace entities, background jobs, storage, observability, errors, testing, CI, metering, entitlements, notifications, audit and billing.

- **Users:** every user; administrators; the engineering team.
- **Graph connection:** organizations and brands are the roots of every graph edge; tenant context and RLS protect every edge; usage events attribute every costly operation to an organization.
- **References:** ADR 0001–0010 in `docs/decisions/architecture-decision-records/`.

## 2. Feature inventory

| ID | Feature | Status | Phase | Complexity | Depends on | Data source / provider |
| --- | --- | --- | --- | --- | --- | --- |
| PLT-01 | Email/password authentication & DB sessions (Better Auth) | Tested | 1 | M | Postgres | Better Auth 1.7 |
| PLT-02 | OAuth sign-in, email verification, password reset, 2FA | Planned | 2–15 | M | PLT-01, email provider | Better Auth plugins |
| PLT-03 | Organizations (create, rename, slug) | Tested | 1 | M | PLT-01 | Internal |
| PLT-04 | Memberships (list, change role, remove) | Tested | 1 | M | PLT-03 | Internal |
| PLT-05 | Roles owner/admin/member/viewer + code-defined permissions | Tested | 1 | M | PLT-04 | Internal (ADR 0007) |
| PLT-06 | Tenant context + PostgreSQL RLS (`withTenant`, `withUser`) | Tested | 1 | L | Postgres roles | Internal (ADR 0005) |
| PLT-07 | App shell, design system & organization switcher | Tested | 1 | M | PLT-03 | Tailwind, shadcn/ui |
| PLT-08 | Brands CRUD (pulled forward from Phase 2) | Tested | 1 | M | PLT-06 | Internal |
| PLT-09 | Job foundation (pg-boss, `job_runs`, workers app) | Tested | 1 | L | Postgres | pg-boss 12 (ADR 0008) |
| PLT-10 | Storage abstraction + local filesystem driver | Tested | 1 | S | — | Local FS |
| PLT-11 | Structured logging (pino, request IDs) | Implemented | 1 | S | — | pino |
| PLT-12 | Error handling (typed application errors, API error envelope) | Tested | 1 | S | — | Internal |
| PLT-13 | Testing infrastructure: Vitest unit/integration, tenant-isolation suite, Docker Compose Postgres | Tested | 1 | M | PLT-06 | Vitest, Docker |
| PLT-14 | End-to-end tests (Playwright) | Tested | 1 | M | PLT-07 | Playwright |
| PLT-15 | Audit logs (append-only) | Tested | 1 | M | PLT-06 | Internal |
| PLT-16 | CI checks (GitHub Actions: typecheck, lint, test, build) | Implemented (not yet run on GitHub) | 1 | S | PLT-13 | GitHub Actions |
| PLT-17 | Member invitations | Tested (shareable links; email delivery pending) | 2 | M | PLT-04, email provider | Transactional email |
| PLT-18 | Usage metering (`usage_events`: tokens, runs, crawls, cost) | Tested | 2 | M | PLT-09 | Internal |
| PLT-19 | Entitlements & quotas (configurable plans, not hard-coded) | Tested | 2–3 | M | PLT-18 | Internal |
| PLT-20 | Notifications (in-app first; email/Slack later) | Tested (in-app notifications with per-member preferences; email/Slack pending) | 3 | M | PLT-09 | Email, Slack |
| PLT-21 | Billing & subscriptions | Tested (Paddle as merchant of record, ADR 0035; Free, Starter $99, Growth $399; verified in Paddle sandbox; live payments need Paddle review) | 14 | L | PLT-19 | Stripe (Billing API) |
| PLT-22 | S3 storage driver | Planned | 2/15 | S | PLT-10 | AWS S3 |
| PLT-23 | SQS queue driver | Planned | 15 | M | PLT-09 | AWS SQS |
| PLT-24 | Activity logs (user-facing feed) | Planned | 8 | S | PLT-06 | Internal |
| PLT-25 | Integration framework (adapters, encrypted credentials, health) | Planned | 2–5 | L | PLT-09 | KMS / local key |
| PLT-26 | Rate limiting (per user/org/key) | Planned | 2 | M | — | Postgres/in-memory → Redis |
| PLT-27 | Domain events (outbox) | Planned | 2 | M | PLT-09 | Internal |
| PLT-28 | Metrics & traces (OpenTelemetry) | Planned | 15 | M | PLT-11 | CloudWatch / OTel |
| PLT-29 | Workspaces/projects grouping within an organization | Planned | 2 | S | PLT-08 | Internal |
| PLT-30 | Demo dataset (clearly labelled DEMO, isolated org) | Planned | 2 | S | PLT-08 | Fixtures |

## 3. Feature group specs

### 3.1 Identity (PLT-01, 02)
- **Description:** Email/password sign-up and sign-in via Better Auth with database sessions in HTTP-only, `SameSite=Lax`, `Secure` (prod) cookies.
- **Journey:** `/sign-up` → name, email, password → session created → redirected to onboarding (create organization). `/sign-in` → dashboard of last-used org. Sign-out revokes the session.
- **Inputs:** name, email, password (min length 10, max 128). **Outputs:** user, session.
- **Data:** `user`, `session`, `account`, `verification` (Better Auth tables, not tenant-scoped).
- **API:** `/api/auth/*` (Better Auth handler).
- **Permissions:** public (rate-limited).
- **Acceptance:** 1. Passwords stored only as hashes. 2. Duplicate email sign-up fails with a generic message. 3. Expired/revoked session redirects protected pages to `/sign-in` and returns 401 on APIs. 4. Sign-out invalidates the session server-side.
- **Testing:** e2e sign-up/sign-in/sign-out; integration test for expired session rejection.
- **Complexity:** M.

### 3.2 Organizations, memberships, roles (PLT-03, 04, 05)
- **Description:** A user creates organizations (becomes owner), switches between them, manages members and roles.
- **Journey:** Onboarding → *Create organization* (name → slug) → `/o/{slug}`. Settings → Team: list members, change roles, remove members.
- **Data:** `organizations`, `memberships(organization_id, user_id, role)` unique per pair.
- **API:** implemented: `GET /api/v1/me/organizations`, `GET|POST /api/v1/orgs/{orgId}/brands`, `GET|PATCH|DELETE /api/v1/orgs/{orgId}/brands/{brandId}`. Planned: `POST /api/v1/orgs`, `GET|PATCH /api/v1/orgs/{orgId}`, `GET /api/v1/orgs/{orgId}/members`, `PATCH|DELETE …/members/{membershipId}`. The UI uses server actions backed by the same domain services.
- **Permissions (code-defined):**

| Permission | owner | admin | member | viewer |
| --- | :-: | :-: | :-: | :-: |
| `org:read` | ✓ | ✓ | ✓ | ✓ |
| `org:update` | ✓ | ✓ | | |
| `org:delete` | ✓ | | | |
| `member:read` | ✓ | ✓ | ✓ | ✓ |
| `member:manage` | ✓ | ✓ | | |
| `brand:read` | ✓ | ✓ | ✓ | ✓ |
| `brand:write` | ✓ | ✓ | ✓ | |
| `job:read` | ✓ | ✓ | ✓ | ✓ |
| `audit:read` | ✓ | ✓ | | |

- **Acceptance:** 1. Creator becomes owner atomically with organization creation (single transaction). 2. Slugs unique; collisions get a suffix. 3. Last owner cannot be demoted or removed. 4. Only owners grant/revoke `owner`. 5. Users cannot change their own role. 6. Non-members requesting `/o/{slug}` get 404 (no existence leak). 7. UI hides controls the user lacks permission for, **and** the server rejects the action (tested directly).
- **Testing:** unit (permission matrix, invariants), integration (transactions), security (privilege escalation, invalid org IDs).
- **Complexity:** M.

### 3.3 Tenant context & RLS (PLT-06)
- **Description:** Every customer-owned table has `organization_id`, RLS enabled and forced; the app connects as `agp_app` (no BYPASSRLS). `withTenant(ctx, fn)` runs `fn` in a transaction after `set_config('app.org_id', orgId, true)`; `withUser(userId, fn)` sets `app.user_id` for pre-tenant lookups.
- **Acceptance:** 1. Outside `withTenant`, tenant tables return zero rows. 2. Org A context cannot read, update or delete Org B rows (insert with B's ID is rejected by `WITH CHECK`). 3. Context does not leak between sequential transactions on the same pooled connection. 4. Tests run against real Postgres as `agp_app`.
- **Testing:** dedicated `tenant-isolation` suite (read/update/delete/insert cross-tenant, pool-leak test).
- **Complexity:** L.

### 3.4 App shell & design system (PLT-07)
- **Description:** Authenticated layout with collapsible sidebar (navigation map from master PRD; only implemented sections enabled), organization switcher, user menu, page header pattern, empty/loading/error states, design tokens (Tailwind v4 theme variables), shadcn/ui primitives.
- **Acceptance:** 1. Switcher lists only the user's organizations. 2. Unimplemented navigation entries are not linked to placeholder pages showing fake data. 3. Keyboard-accessible navigation, visible focus states, WCAG AA contrast.
- **Complexity:** M.

### 3.5 Brands (PLT-08)
- **Description:** First tenant-scoped business entity: name, primary domain, description; unique name per org.
- **API:** `GET|POST /api/v1/orgs/{orgId}/brands`, `GET|PATCH|DELETE …/brands/{brandId}`.
- **Permissions:** `brand:read`, `brand:write`, `brand:delete`.
- **Acceptance:** 1. Domain normalized (lowercase hostname, no scheme/path) and validated. 2. Duplicate name in same org → 409 conflict. 3. Viewer cannot create (403). 4. Cross-tenant access → 404.
- **Testing:** unit (validation/normalization), integration (repository), API handler tests, e2e create brand, tenant-isolation.
- **Complexity:** M.

### 3.6 Job foundation (PLT-09)
- **Description:** Typed job definitions (name, Zod payload, retry policy, timeout, singleton/idempotency key). `JobQueue` interface with pg-boss implementation. Tenant-owned `job_runs` table (status `queued|running|succeeded|failed|cancelled`, progress, attempts, error, timestamps). Workers app executes handlers inside `withTenant`.
- **API:** `GET /api/v1/orgs/{orgId}/jobs/{jobId}`.
- **Acceptance:** 1. Enqueue returns a `job_run` ID; status visible via API. 2. Invalid payload rejected at enqueue and at execution. 3. Same idempotency key while a run is active does not create a duplicate. 4. Failures retried per policy, then marked failed with error details; dead-letter queue configured. 5. Web requests never wait for job completion.
- **Testing:** integration test enqueue → worker → `succeeded`; retry/failure tests.
- **Complexity:** L.

### 3.7 Storage, logging, errors (PLT-10, 11, 12)
- **Storage:** `StorageDriver` interface (`put`, `get`, `delete`, `exists`), keys always prefixed `org/{orgId}/…`; local FS driver with path-traversal protection; S3 driver later (PLT-22).
- **Logging:** pino JSON logs; request ID propagated; secrets/PII redaction list; no `console.log` in production code.
- **Errors:** `AppError` subclasses (`ValidationError`, `NotFoundError`, `ForbiddenError`, `ConflictError`, `UnauthorizedError`) mapped centrally to HTTP status and `{ error: { code, message, details, requestId } }`; unknown errors → 500 without internals.
- **Acceptance:** traversal keys (`../`) rejected; error mapper unit-tested; logs contain request ID.
- **Complexity:** S each.

### 3.8 Testing & CI (PLT-13, 14, 16)
- **Description:** Vitest for unit and integration (real Postgres via Docker Compose, migrations applied, tests run as `agp_app`); Playwright e2e against a production build; GitHub Actions with a Postgres service running typecheck, lint, unit, integration, build (e2e on main).
- **Acceptance:** CI fails on any type, lint or test failure; a phase is not complete without a green run.
- **Complexity:** M.

### 3.9 Metering, entitlements, billing (PLT-18, 19, 21)
- **Description:** Every costly operation (model tokens, answer-engine runs, crawl pages, browser minutes, agent steps) emits a `usage_event` with org, quantity, unit, estimated cost and source job. Entitlements are data (`plans`, `plan_limits`, per-org overrides) — no prices or limits hard-coded in business logic. Billing integrates Stripe later.
- **Acceptance:** 1. A job exceeding an org quota is rejected before execution with `quota_exceeded`. 2. Limits change without deploy. 3. Usage totals reconcile with provider-reported tokens within tolerance.
- **Complexity:** M (metering/entitlements), L (billing).

### 3.10 Notifications, audit, activity (PLT-15, 20, 24)
- **Audit logs:** security-relevant events (sign-in, role change, member removal, API key creation, publish, ad change) with actor, org, target, IP, user agent, request ID; append-only (DB grants insert/select only).
- **Notifications:** in-app inbox; email and Slack channels later; user preferences.
- **Activity logs:** user-facing feed of entity changes.
- **Acceptance:** role changes produce audit entries; app role cannot update/delete audit rows.
- **Complexity:** M.

## 4. Risks / open questions
- Better Auth + Prisma 7 adapter compatibility — verified by integration tests in Phase 1.
- RLS + Prisma interactive transactions add latency; measure and tune pool size.
- pg-boss throughput ceiling before SQS — monitor queue latency.
- Open: email provider (SES vs Postmark/Resend) for invitations and notifications.
