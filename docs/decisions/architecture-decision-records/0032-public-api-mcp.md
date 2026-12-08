# ADR 0032 — Public API and MCP: scoped keys acting as their creator, one authorization path

**Status:** Accepted · 2026-12-04

## Context
Phase 14 opens the platform to customers' own tools: REST with OpenAPI, and an MCP server for AI assistants. The exit criterion: "cross-tenant and scope-misuse API tests pass; MCP tools use domain services". Billing (Stripe) and webhooks are part of the phase but need a Stripe account; they follow in the next milestone.

## Decision
- **Keys (API-01).**
  - Format: `agp_live_` plus 40 random alphanumerics. Only the sha256 is stored (`api_keys.key_hash`), with a short prefix for recognition. The key is shown once.
  - A key belongs to an organization and **acts as the member who created it, limited to its scopes**. It stops working when revoked, expired, or when that member leaves; all of these answer the same 401.
  - Only `api_key:manage` (admins and owners) creates keys, and only with scopes their own role has.
- **Scopes in one place.** `TenantContext.scopes` is set for key requests. `can()` and `assertPermission()` require both the role and the scope, so every domain service enforces key scopes with no second authorization path.
  - Allowed scopes: `brand:read`, `visibility:read`, `visibility:run`, `prompt:write`, `revenue:read`, `job:read`.
  - Members, keys, CMS credentials and customer-data imports stay session-only.
- **Key lookup.** The bearer token is hashed. `withApiKeyHash` sets `app.api_key_hash`, and a SELECT-only policy exposes the one matching key row. The organization is then resolved through the creator's membership, as for a session.
- **REST (API-02).**
  - `/api/v1/orgs/{orgId}/brands/{brandId}/{visibility|prompts|runs|shopping|revenue}` plus the existing brand routes.
  - The handler accepts a session or a Bearer key. A key for another organization answers 404, like an organization that does not exist. Same `{ data }` and `{ error }` envelope.
  - The public tracking key is left out of revenue responses.
- **Rate limits (API-06).** Per key (or user) and route class per minute: read 120, write 30, trigger 10. `RateLimit-*` headers on every response, `Retry-After` on 429. In-process for now; a shared store comes with the AWS deployment (ADR 0010).
- **OpenAPI 3.1** at `/api/v1/openapi.json`, built from the services' Zod schemas. A contract test checks that every documented path has a route file, and that every org route is documented.
- **MCP (API-08)** at `/api/mcp`.
  - Streamable HTTP, stateless: one JSON-RPC message per POST, JSON response, 202 for notifications, no SSE. Protocol versions 2025-11-25, 2025-06-18 and 2025-03-26.
  - Methods: `initialize`, `ping`, `tools/list`, `tools/call`.
  - Seven tools, each a thin wrapper over the app's domain service, run with the key's tenant context: `list_brands`, `get_visibility`, `list_prompts`, `add_prompt`, `run_monitoring`, `get_shopping`, `get_revenue`. Input schemas come from Zod.
  - Scope and tenancy failures return tool errors (`isError`). Browser origins other than the app are refused (DNS-rebinding protection).

## Consequences
- **Tested** with real keys against the database: scope misuse, cross-tenant access, revoked, expired, malformed and orphaned keys, hash-only storage, and every MCP method and tool error. End to end over HTTP: key created in the UI, then REST, rate-limit headers, 401, 403, 404 and 422, OpenAPI, MCP, origin refusal, and revocation.
- **MCP uses API keys, not OAuth.** Clients that require MCP OAuth (authorization-server discovery) cannot connect until OAuth is added. Clients that accept a bearer header work now.
- **Not built yet:**
  - outgoing webhooks and exports;
  - `Idempotency-Key` storage;
  - cursor pagination on list endpoints (lists are bounded today);
  - Stripe billing.
