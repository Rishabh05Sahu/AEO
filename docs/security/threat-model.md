# Threat Model

STRIDE categories: **S**poofing, **T**ampering, **R**epudiation, **I**nformation disclosure, **D**enial of service, **E**levation of privilege.
Status column: ✅ in place (Phase 1), 🟡 partial, ⏳ planned with the owning module.

## 1. Assets

Customer data (prompts, answers, competitors, content, CRM/revenue data), integration credentials, session tokens, API keys, AI provider budgets, and the integrity of published content and ad campaigns.

## 2. Threats and mitigations

| # | Threat | STRIDE | Mitigations | Status |
| --- | --- | --- | --- | --- |
| 1 | **Cross-tenant data access** — user of Org A reads or writes Org B data via a crafted org id, slug or resource id | I, T | Server-side membership resolution; `withTenant` + RLS (`FORCE`, `agp_app` without BYPASSRLS); repositories scope by org; `NOT_FOUND` for foreign ids; DB-backed isolation tests | ✅ |
| 2 | **IDOR** within a tenant (e.g. editing a resource the role may not edit) | E | Permission checks in services; ids are never trusted without a scoped lookup | ✅ |
| 3 | **Session theft / fixation** | S | HTTP-only, Secure, SameSite cookies; session rotation on sign-in; revocation; HTTPS and HSTS | ✅ / HSTS ⏳ (prod) |
| 4 | **Credential stuffing / brute force** | S, D | Better Auth rate limiting, WAF rate rules, generic errors; 2FA and breached-password check | 🟡 |
| 5 | **CSRF** on state-changing requests | T | SameSite=Lax, Origin checks, server action origin validation | ✅ |
| 6 | **XSS** via brand names, AI answers or crawled content rendered in the UI | T, I | React escaping; sanitize rich text; CSP; AI answer text rendered as text or sanitized markdown | 🟡 (CSP ⏳) |
| 7 | **SSRF** through crawlers, robots checks, webhook URLs or CMS URLs that hit internal services or cloud metadata | I, E | Safe fetcher: DNS resolution + private/link-local/metadata range blocking (IPv4/IPv6), pinned IP connection, redirect re-validation, size/time limits; isolated egress subnet later | ⏳ (with first fetcher) |
| 8 | **Prompt injection** — crawled pages, answers or uploads instruct agents to exfiltrate data or take actions | T, E, I | External content is delimited as untrusted data; tool allowlists; permission checks per tool; approval gates for external actions; no secrets or shell access for agents; output schema validation | ⏳ (Module I) |
| 9 | **Malicious uploads** (malware, zip bombs, polyglots, huge files) | D, T | Size and type limits; content sniffing; parse in workers with resource limits; storage under random keys; no direct execution; AV scan for documents later | ⏳ |
| 10 | **Secret leakage** via logs, errors, client bundles or repo | I | Logger redaction; generic 500s; server-only modules; `.env` gitignored; Secrets Manager; CI secret scanning | 🟡 |
| 11 | **Integration credential compromise** | I, E | KMS envelope encryption; decrypt only at point of use; minimal scopes; revoke deletes credentials; access audited | ⏳ |
| 12 | **API key misuse** (leaked key, over-broad scope, used against another org) | S, E | Hashed storage; prefix identification; per-key scopes ≤ creator's permissions; key-org must equal path org; rotation and last-used tracking; rate limits | ⏳ (Phase 10) |
| 13 | **Privilege escalation** (admin grants self owner, member edits roles, last owner removed) | E | Domain invariants (owner-only owner grants, no self role change, last-owner protection); audit log | ✅ |
| 14 | **Repudiation** of sensitive changes | R | `audit_logs` in the same transaction with actor, request id and changed fields; append-only for the app role (no UPDATE/DELETE grant) | ✅ |
| 15 | **Supply-chain compromise** (malicious dependency) | T | Frozen lockfile; dependency review; `pnpm audit`; minimal dependencies; pinned base images | 🟡 |
| 16 | **Cost abuse / DoS by a tenant** (unbounded prompt runs, crawls, agent loops) | D | Entitlements and quotas per org; per-org fan-out caps; rate limits; agent budgets; usage metering and alerts | 🟡 (metering ⏳) |
| 17 | **Queue poisoning** — malformed or forged job payloads | T | Zod validation on handle; jobs enqueued only by server code; tenant context re-resolved in the worker | ✅ |
| 18 | **Tenant context leak across pooled connections** | I | Transaction-local `set_config(..., true)` only; never session-level `SET`; tested | ✅ |
| 19 | **Unauthorized external actions** (publishing, ad changes) by automation | T, E | Separate write permissions and scopes; approval requests; non-idempotent jobs are not auto-retried; publishing history | ⏳ |
| 20 | **Webhook spoofing / replay** | S, T | Provider signature verification, timestamp window, per-integration secrets | ⏳ |

## 3. Residual risks and review cadence

- Third-party AI providers process prompt text. This is disclosed in customer terms; there is a per-provider data-processing review.
- Backups may contain data after deletion until they expire ([retention](../database/data-retention.md)).
- Review this model whenever a module introduces a new trust boundary (fetchers, uploads, agents, write integrations), and at least quarterly.
