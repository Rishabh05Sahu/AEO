# Security Model

Related: [authorization.md](authorization.md), [threat-model.md](threat-model.md), [tenant-isolation.md](../database/tenant-isolation.md), ADRs [0005](../decisions/architecture-decision-records/0005-row-level-security.md), [0006](../decisions/architecture-decision-records/0006-better-auth-own-tenancy.md), [0007](../decisions/architecture-decision-records/0007-code-defined-roles.md).

## 1. Trust boundaries

```mermaid
flowchart LR
  subgraph Untrusted
    BR[Browser input]
    API[API clients]
    EXT[Provider responses,<br/>crawled pages, uploads,<br/>AI model output]
  end
  subgraph Server["Trusted server code"]
    WEB[apps/web]
    WK[apps/workers]
    DOM[domain services]
  end
  DB[(Postgres<br/>RLS as agp_app)]
  SEC[Secrets Manager / KMS]
  BR --> WEB
  API --> WEB
  EXT --> WK
  WEB --> DOM
  WK --> DOM
  DOM --> DB
  WK --> SEC
  WEB --> SEC
```

**Everything crossing into the server is untrusted.** That includes AI-generated text and data fetched by our own workers. All of it is validated with Zod and treated as data, never as instructions or code.

## 2. Principles

1. **Authenticate → authorize → scope → execute.** Every request follows this order, and every job repeats it for its stored tenant context.
2. **Fail closed.** Missing tenant context means zero rows (RLS). A missing permission means `FORBIDDEN`. An unknown org means `NOT_FOUND`.
3. **Least privilege.** The runtime DB role cannot bypass RLS or alter the schema. Agents get allowlisted tools only. Integrations request minimal scopes, with read and write separated.
4. **Defence in depth** for tenancy: application checks + repository scoping + RLS.
5. **No secrets in code, logs, docs or `.env.example`.**
6. **UI hiding is not authorization.**

## 3. Authentication

- Better Auth with email and password. Passwords are hashed by Better Auth's default algorithm (scrypt). Minimum length is 8 (raise to 12 plus a breached-password check before GA).
- Database sessions in an HTTP-only cookie: `Secure` in production, `SameSite=Lax`, expiry with rolling refresh. Sessions are revocable (sign out, sign out everywhere, admin revoke).
- `BETTER_AUTH_SECRET` comes from Secrets Manager. `trustedOrigins` is configured.
- Planned: email verification, password reset, OAuth (Google, Microsoft), TOTP 2FA, enterprise SSO (SAML/OIDC) and SCIM.

## 4. Authorization and tenancy

- `TenantContext { organizationId, userId, role, permissions }` is resolved server-side from the session and a membership lookup. The org slug or id in the URL is only a lookup key.
- Services call `assertPermission(ctx, permission)`. See the [matrix](authorization.md).
- Data access runs inside `withTenant(ctx, fn)`, which sets `app.org_id` transaction-locally. RLS policies on every tenant table compare `organization_id` to it.
- Cross-tenant access attempts return `NOT_FOUND` and are logged at warn level with the actor and target.

## 5. Web application protections

| Threat | Control |
| --- | --- |
| CSRF | `SameSite=Lax` cookies; Origin/Host check on state-changing requests; Next.js server actions' built-in origin check; Better Auth's CSRF checks |
| XSS | React escaping; no `dangerouslySetInnerHTML` except sanitized rich text (Tiptap output through a sanitizer); CSP header (nonce-based script policy planned) |
| Clickjacking | `frame-ancestors 'none'` / `X-Frame-Options: DENY` |
| Transport | HTTPS only, HSTS in production |
| Headers | `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy` |
| Mass assignment | Zod schemas whitelist writable fields; `organizationId` never comes from the body |
| Enumeration | Generic auth errors; `NOT_FOUND` for foreign resources |

## 6. Outbound requests (SSRF)

Every fetch of customer-supplied URLs (crawler, robots check, webhooks out, CMS URLs) goes through a **safe fetcher**:
- `http`/`https` only; default ports or an explicit allowlist.
- Resolve DNS first and reject private, loopback, link-local, CGNAT, multicast and cloud metadata ranges (`169.254.169.254`, `fd00::/8`, …) for IPv4 and IPv6. Connect to the resolved IP (no re-resolution, to prevent DNS rebinding).
- Re-validate every redirect hop, capped at 5.
- Timeouts, a response-size cap, and a content-type allowlist.
- Later: run crawlers in an isolated subnet with egress-only access.

## 7. Secrets and credentials

- Application secrets live in Secrets Manager and are injected at runtime. Locally they come from `.env` (gitignored).
- Integration credentials use envelope encryption with KMS ([integration-architecture](../architecture/integration-architecture.md#2-credential-storage)).
- API keys are shown once and stored as an SHA-256 hash with a prefix for identification.
- The logger redacts `authorization`, `cookie`, `password`, `token`, `secret` and `apiKey` paths.

## 8. AI and agent safety

- Model input marks external content as untrusted data in delimited blocks. System instructions are never built from external content.
- Model outputs are parsed with Zod structured schemas. Failures are retried or rejected, never executed loosely.
- Agents have no shell, no access to secrets, and no arbitrary network: tools are allowlisted and permission-checked against the run's tenant context.
- Approval gates protect publishing, outbound messages and ad changes. Every tool call is logged.
- Budgets (tokens, cost, steps, time) apply per run and per org.

## 9. Auditing and monitoring

- `audit_logs` records security-relevant changes (membership, roles, brands, integrations, exports, API keys) with the actor, target and request id.
- Alerts (planned): authentication failure spikes, cross-tenant denial spikes, unusual export volume, and job failure rates.

## 10. Supply chain

- Lockfile committed; `pnpm install --frozen-lockfile` in CI; Dependabot/Renovate with review.
- `pnpm audit` in CI (fails on high or critical severity in production dependencies).
- Packages are added only with a justification (problem, alternatives, license).
- Docker images use pinned base digests and run as non-root.
