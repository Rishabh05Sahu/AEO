# ADR 0011 — Outbound fetch policy for customer-supplied URLs

**Status:** Accepted · 2026-11-30

## Context
Crawlers, robots/sitemap checks, page audits and integrations fetch URLs that customers control. Without controls, a customer could point the platform at internal addresses (cloud metadata `169.254.169.254`, the database, other services). That is SSRF.

## Decision
All server-side fetches of customer-influenced URLs go through `safeFetch` in `@acknowleg/http`:
- Only `http`/`https`, default ports, no credentials in URLs.
- Destination addresses are checked **inside the connection's DNS lookup** (undici `Agent` with a guarded `lookup`), so a hostname cannot resolve to a public IP at check time and a private IP at connect time (DNS rebinding). IP-literal hosts are checked directly.
- Blocked ranges: loopback, RFC 1918, link-local, CGNAT, multicast, reserved and documentation ranges, IPv6 ULA/link-local, and IPv4-mapped forms of all of these.
- Redirects are followed manually (max 3), and every hop is re-validated.
- Response size (default 1 MB) and total time (default 10 s) are bounded.
- Fetches run in workers, never inside web requests.

## Alternatives
- An egress proxy (e.g. Smokescreen) — stronger network-level control. Recommended in AWS in addition to this library, not instead of it.
- Validating the URL only before fetching — vulnerable to DNS rebinding. Rejected.

## Consequences
Policy violations surface as `BlockedDestinationError`, which job handlers treat as non-retryable.
