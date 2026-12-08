# Pre-launch security review (2026-12-04)

This is the review the roadmap requires before real customers ("first production-ready milestone"). It covers the code and configuration. Items that need the deployed system are listed as open.

## Done

| Area | Finding | Action |
| --- | --- | --- |
| **Dependencies** | `pnpm audit` found 1 critical and 2 high. All three are transitive dependencies of the Prisma CLI: `cross-spawn` (Windows-only command injection) and `effect` (ReDoS in schema compilation). None is reachable from request handling. | Patched versions pinned in `pnpm-workspace.yaml` overrides. The audit now reports **no known vulnerabilities** (production and development). |
| **Browser headers** | There was no content security policy and no frame protection, so the app could be clickjacked. | Production now sends: CSP (`default-src 'self'`, Paddle allowed, `frame-ancestors 'none'`, `object-src 'none'`), `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy` and `Permissions-Policy`. Caddy adds HSTS. Verified by the full e2e suite on a production build and by the image rehearsal. |
| **Account recovery and ownership** | There was no password reset and no email verification, so anyone could register any address. | Password reset: 1-hour token; other sessions revoked on reset; the response is identical for unknown addresses. Verification email on sign-up, and `AUTH_REQUIRE_EMAIL_VERIFICATION=on` blocks sign-in until it is confirmed. Auth emails never throw into the request, which prevents account enumeration through errors. Covered by e2e. |
| **Email links** | Links in emails must not come from the request's Host header. | Links are built from `APP_URL` (invitations) and Better Auth's configured `baseURL`. |
| **Data rights** | There was no data export and no deletion. | Owner-only export (`org:export`): secret columns and hash columns are excluded, and tables are discovered from the schema. Owner-only deletion: the name must be typed back, it is blocked while a paid plan is active, and every tenant table cascades. Integration and e2e tested, including that other organizations are untouched. |
| **Sessions** | 7-day sessions; cookies are `Secure` behind HTTPS (Better Auth with an https `baseURL`). Auth rate limiting is on in production (in memory, which suits one web process). | No change needed. |
| **Client IP** | Rate limits and auth read `X-Forwarded-For`. | Caddy replaces that header for untrusted clients, so it cannot be spoofed while Caddy is the only entry point. If Cloudflare is added, Caddy's `trusted_proxies` must list Cloudflare's ranges. |
| **Secrets in deployment** | The production environment lives on the server only (mode 600). The image excludes `.env*` (`.dockerignore`). The deploy archive excludes `.env*`. | Template only: `env.production.example`. |
| **Server exposure** | Inbound: 80/443 public; SSH key-only from one IP. IMDSv2 required. Encrypted disk. Containers run as the non-root `node` user. | In `provision.sh` and the `Dockerfile`. |

## Previously verified (unchanged)

- RLS on every tenant table, with a coverage guard test.
- The runtime role cannot bypass RLS.
- The tenant-isolation suite.
- The SSRF-guarded transport for all outbound integrations.
- Encrypted integration credentials.
- API key scopes are checked by the same permission function as the app.
- Signed webhooks.

## Open (needs the deployed system or a decision)

1. Run the tenant-isolation suite against the **deployed** database role (Neon Sydney).
2. Check with Paddle checkout in production that the CSP allows every Paddle resource it uses.
3. Choose an email provider; set SMTP and `AUTH_REQUIRE_EMAIL_VERIFICATION=on`.
4. Rotate the credentials exposed during development (OpenAI, Google, Neon owner, HubSpot developer key), and use new production values.
5. Turn on MFA for the AWS root user.
6. Cloudflare WAF and bot protection; centralized logs and alerting.
7. Self-service account deletion (deleting a user, as opposed to an organization). Today it is on request.
