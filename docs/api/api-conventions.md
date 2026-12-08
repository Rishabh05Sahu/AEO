# API Conventions

These rules apply to every route under `/api/v1`. The UI's server actions follow the same validation, authorization and error rules: both call the same `@acknowleg/domain` services.

## 1. Versioning and resources

- Version in the path: `/api/v1/...`. Breaking changes require `/api/v2`. Additive changes (new fields, new endpoints) do not.
- Tenant resources are nested under the organization: `/api/v1/orgs/{orgId}/brands/{brandId}`.
- Plural kebab-case nouns (`/prompt-groups`). JSON fields use camelCase.
- Actions that are not CRUD use a sub-resource verb: `POST /orgs/{orgId}/prompts/{id}/runs`.
- Long-running operations return `202 Accepted` with a job run: `{ data: { jobRunId, status: "queued" } }`. Poll `GET /orgs/{orgId}/job-runs/{id}`.

| Method | Use |
| --- | --- |
| `GET` | Read (list / item) |
| `POST` | Create, or trigger an action |
| `PATCH` | Partial update |
| `DELETE` | Delete / archive |

## 2. Response envelope

Success:
```json
{ "data": { "id": "0193…", "name": "Acme" } }
{ "data": [ … ], "meta": { "nextCursor": "eyJ…", "limit": 50 } }
```

Error:
```json
{
  "error": {
    "code": "VALIDATION_FAILED",
    "message": "Request body is invalid.",
    "details": { "fieldErrors": { "domain": ["Invalid domain"] } },
    "requestId": "req_01J…"
  }
}
```

## 3. Error codes

| Code | HTTP | When |
| --- | --- | --- |
| `UNAUTHENTICATED` | 401 | No or expired session / API key |
| `FORBIDDEN` | 403 | Authenticated member without the required permission |
| `NOT_FOUND` | 404 | Resource missing, **or it belongs to another organization**, **or the caller is not a member of `orgId`**. Hides whether other tenants' resources exist |
| `VALIDATION_FAILED` | 400 (malformed JSON / query) · 422 (schema validation) | Zod failure; `details` carries flattened field errors |
| `CONFLICT` | 409 | Unique constraint (duplicate slug/domain), state conflict, or idempotency key reused with a different body |
| `RATE_LIMITED` | 429 | Includes a `Retry-After` header |
| `ENTITLEMENT_EXCEEDED` | 402 | Plan quota reached (planned) |
| `INTERNAL` | 500 | Unexpected error. The message is generic; details are only in logs (by `requestId`) |

Errors are produced by mapping `AppError` subclasses in one place (the route-handler wrapper). Prisma errors are translated (`P2002` → `CONFLICT`, `P2025` → `NOT_FOUND`). Stack traces never reach clients.

## 4. Pagination, filtering, sorting, search

- **Cursor pagination:** `?limit=50&cursor=<opaque>` (default 50, max 200). The cursor encodes the sort key and id. `meta.nextCursor` is null at the end. There is no offset pagination on large tables.
- **Filtering:** explicit, documented query parameters per resource (`?engine=perplexity&locale=en-US&from=2026-11-01&to=2026-11-29`). Every parameter is validated by Zod. There is no generic filter DSL.
- **Sorting:** `?sort=createdAt` or `?sort=-createdAt` from a per-resource allowlist.
- **Search:** `?q=` with a per-resource meaning (name/domain prefix or full-text where indexed).
- **Date ranges** are ISO-8601. They are inclusive `from`, exclusive `to`, in UTC unless `tz` is given for bucketing.

## 5. Idempotency

- `POST` endpoints that create resources or trigger costly or external actions accept an `Idempotency-Key` header (≤ 255 chars).
- Keys are stored per `(organization, key)` for 24 hours with a hash of the request and the response. A replay with the same body returns the stored response; a replay with a different body returns `CONFLICT`.
- Job triggers also map the key to the job's `idempotency_key`.
- Built in Phase 14 (ADR 0033): the key is claimed before the request runs, so a concurrent duplicate gets 409 instead of a second run. Replays carry `Idempotent-Replayed: true`. Errors and 5xx release the key.

## 6. Authentication

| Phase | Method |
| --- | --- |
| 1 | Session cookie (Better Auth, HTTP-only, `SameSite=Lax`, `Secure` in production). State-changing requests require same-origin (Origin check) |
| 14 (built, ADR 0032) | Organization-scoped API keys: `Authorization: Bearer agp_live_…`. Only a hash is stored. A key acts as its creator limited to its scopes (`TenantContext.scopes`, checked by `can()`). The key's org must match the `orgId` in the path, else 404 |

API keys and the MCP server resolve to the same `TenantContext` and call the same services. There is no separate authorization path.

## 7. Rate limiting

- Per user and per API key, per route class (`auth`, `read`, `write`, `trigger`). In-memory token buckets in Phase 1 (single instance); Redis-backed when scaled ([ADR 0010](../decisions/architecture-decision-records/0010-defer-redis-clickhouse-temporal.md)).
- Responses include `RateLimit-Limit`, `RateLimit-Remaining` and `RateLimit-Reset`.
- Auth endpoints are additionally protected by Better Auth's rate limiter and by WAF rules.

## 8. Correlation IDs

- Accept an inbound `x-request-id` if it is valid (≤ 128 chars, `[A-Za-z0-9_-]`). Otherwise generate one.
- Echo it in the response header and in `error.requestId`. Bind it to the logger and propagate it into enqueued jobs (`job_runs.request_id`).

## 9. Audit events

Every state-changing operation on security- or business-relevant resources writes an `audit_logs` row in the same transaction: `action` (`brand.created`, `member.role_changed`), actor, target, metadata (changed fields; never secrets) and `request_id`. Reads are not audited, except exports and credential access.

## 10. OpenAPI

- Phase 1: internal routes are documented in this file and in the Zod schemas.
- Built in Phase 14: the OpenAPI 3.1 document is assembled in `apps/web/src/server/api/openapi.ts` with Zod's native JSON Schema output. It is published at `/api/v1/openapi.json`, and a unit test checks that documented paths and route files match.
