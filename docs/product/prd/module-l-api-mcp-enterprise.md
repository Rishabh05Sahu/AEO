# Module L — API, MCP and Enterprise (API)

## 1. Purpose
Expose the platform programmatically (REST, webhooks, MCP) and provide enterprise and agency controls — always through the same authorization and business logic as the application.

- **Users:** developers, data teams, AI-assistant users (MCP), enterprise admins, agencies.
- **Graph connection:** API and MCP are read/write views over the shared graph; they never introduce separate data paths.
- **Rule:** REST handlers and MCP tools call the same domain services under the same tenant context (RLS). No endpoint bypasses tenant isolation.

## 2. Feature inventory

| ID | Feature | Status | Phase | Complexity | Depends on | Data source / provider |
| --- | --- | --- | --- | --- | --- | --- |
| API-01 | Public REST API | Tested (brands, visibility, prompts, runs, shopping, revenue; ADR 0032) | 14 | L | domain services | Internal |
| API-02 | Versioned endpoints (`/api/v1`) | Tested (`/api/v1`) | 1 (conventions), 14 (public) | S | — | Internal |
| API-03 | Organization-scoped API keys | Tested (hash stored, shown once, revocable, expiring; acts as its creator) | 14 | M | PLT tenancy | Internal |
| API-04 | API permissions (key scopes) | Tested (scopes enforced inside `can()`) | 14 | M | API-03, PLT permissions | Internal |
| API-05 | MCP server | Tested (Streamable HTTP at `/api/mcp`, 7 tools, API-key auth; no MCP OAuth yet) | 14 | L | API-03, domain services | MCP spec |
| API-06 | Webhooks (signed, retried) | Tested (transactional outbox, signed, retried 1 min → 24 h, auto-disable; ADR 0033) | 14 | M | PLT events, jobs | Internal |
| API-07 | CSV and JSON exports | Planned | 3+ | M | jobs, storage | Internal |
| API-08 | Scheduled reporting | Planned | 10 | M | scheduler, notifications | Internal |
| API-09 | Integration health monitoring | Planned | 5 | M | INT framework | Internal |
| API-10 | Rate limits | Partial (public API: read 120, write 30, trigger 10 per minute, with RateLimit headers; per instance) | 2 (internal), 14 (public) | M | rate limiter | Postgres now, Redis later (ADR 0010) |
| API-11 | Audit records | Planned | 2 | M | PLT-15 | Internal |
| API-12 | Agency workspace | Planned | 15 | XL | COL-20 | Internal |
| API-13 | Multiple brands and clients | Planned | 2 (brands), 15 (clients) | M | PLT-08 | Internal |
| API-14 | SSO (SAML/OIDC) | Planned | 15 | L | Better Auth SSO plugin or WorkOS | IdP |
| API-15 | SCIM provisioning | Planned | 15 | L | API-14 | IdP |
| API-16 | Enterprise permissions (custom roles) | Planned | 15 | L | ADR 0007 | Internal |
| API-17 | Data export (full org export) | Planned | 15 | L | API-07 | Internal |
| API-18 | Data deletion (org/brand erasure) | Planned | 15 | L | retention design | Internal |
| API-19 | Configurable retention | Planned | 15 | M | data-retention.md | Internal |
| API-20 | OpenAPI documentation | Tested (OpenAPI 3.1 at `/api/v1/openapi.json`, with a contract test) | 14 | M | API-01 | Generated from Zod schemas |
| API-21 | Request correlation IDs | Planned | 1 | S | logging | Internal |
| API-22 | Idempotency keys for mutating endpoints | Tested (24-hour replay, 409 on conflict; ADR 0033) | 2 | M | — | Internal |

## 3. Feature group specs

### 3.1 REST API & conventions (API-01, 02, 10, 20, 21, 22)
- **Description:** Resource-oriented JSON API under `/api/v1/orgs/{orgId}/…`; consistent envelope `{ data, meta }` / `{ error: { code, message, details, requestId } }`; cursor pagination; filter/sort/search params validated by Zod; correlation ID `x-request-id`.
- **User journey:** developer creates API key → reads OpenAPI docs → calls `GET /api/v1/orgs/{orgId}/visibility/summary` with `Authorization: Bearer agp_…`.
- **Data:** `api_keys` (hashed), `usage_events`, `audit_logs`.
- **Permissions:** key scopes map 1:1 to permission strings (e.g. `visibility:read`).
- **Acceptance:** 1. Path `orgId` must match the key's organization; mismatch → 404 (no existence leak). 2. Rate limits return 429 with `Retry-After`. 3. Mutations with the same `Idempotency-Key` return the original result. 4. OpenAPI generated from the same Zod schemas used for validation. 5. Every request is logged with request ID, org, principal and latency.
- **Testing:** contract tests, auth/scope tests, rate-limit tests, cross-tenant API tests.
- **Complexity:** L.

### 3.2 API keys & permissions (API-03, 04)
- **Description:** Keys belong to an organization, have a name, scopes, optional expiry, last-used timestamp; shown once; stored as hash with prefix for lookup.
- **API:** `…/api-keys` CRUD (session-authenticated only — keys cannot mint keys).
- **Permissions:** `apikey:manage`.
- **Acceptance:** 1. A key never exceeds the permissions of the role that created it. 2. Revocation is effective on next request. 3. Key scopes enforced on every endpoint (tested for misuse).
- **Complexity:** M.

### 3.3 MCP server (API-05)
- **Description:** Separate deployable (`apps/mcp`) exposing read tools (visibility, prompts, citations, competitors, pages, opportunities) and selected write tools (create prompt, create task) to MCP clients, authenticated with OAuth or org API keys.
- **Acceptance:** 1. Every tool calls domain services with tenant context. 2. Write tools require explicit scopes and respect approval policies. 3. Tool outputs include provenance fields. 4. Usage metered per org.
- **External:** implement against the current MCP specification and official SDK; verify version before implementation.
- **Complexity:** L.

### 3.4 Webhooks, exports, scheduled reports, integration health (API-06..09)
- **Description:** Signed webhooks (HMAC, timestamp, retries with backoff, delivery log); async exports to object storage with expiring download links; scheduled reports by email/Slack/link; integration health dashboard (last sync, error class, token expiry).
- **Acceptance:** 1. Webhook signature verifiable with documented algorithm; replay window enforced. 2. Export files are tenant-scoped and links expire. 3. Unhealthy integrations raise notifications once per incident, not per failure.
- **Complexity:** M each.

### 3.5 Enterprise & agency (API-11..19)
- **Description:** Audit logs (who did what, when, from where), SSO/SCIM, custom roles, agency workspaces, full export, deletion and retention.
- **Data:** `audit_logs` (append-only, partitioned), `organizations` (retention settings), agency links.
- **Permissions:** `audit:read`, `security:manage`, `org:delete` (owner only).
- **Acceptance:** 1. Audit records cannot be altered by application roles (DB grants: insert/select only). 2. SSO-enforced orgs reject password login for their domain. 3. Deletion removes or anonymizes all org data including object storage within the documented SLA, and is itself audited. 4. Retention jobs delete data past the configured window and report counts.
- **External:** SAML/OIDC IdPs; WorkOS or Better Auth SSO — decide via ADR at Phase 15.
- **Complexity:** XL overall.

## 4. Risks / open questions
- Public API stability commitments — version policy and deprecation windows needed before launch.
- MCP spec evolution — pin and track the spec version.
- Agency roll-ups must not weaken RLS (see COL-20).
