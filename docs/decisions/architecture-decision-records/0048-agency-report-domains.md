# ADR 0048 — Agency report domains with on-demand TLS

**Status:** Accepted · 2026-12-16

## Context
Agencies share client reports (A17) and want them on their own hostname, e.g. `reports.agency.com/r/…`, so their clients never see our domain. That needs a certificate for every agency's hostname, and the app must never serve anything but report pages there.

## Decision
- An organization registers **one subdomain** (`report_domains`, unique hostname, RLS by tenant plus an `app.report_domain` context that reads only the matching row). It is unusable until **verified by DNS**: a CNAME to the app host, or the same IPv4 addresses.
- **Caddy on-demand TLS** issues a certificate on the first visit, after asking `GET /api/tls/ask?domain=…`, which answers 200 only for verified domains. Unknown hostnames never trigger issuance, so the ACME rate limits can't be abused.
- **The middleware** (`proxy.ts`) serves only `/r/*` and static assets on any host other than the app host and internal hosts. The report page resolves the host to its organization and shows only that organization's links.
- Scheduled report emails use the verified domain.

## Consequences
- **Removing the domain:** a removed or changed domain stops working at once; its certificate expires unused.
- **Apex domains:** these are refused (a CNAME at the apex is not portable). A subdomain is required.
- **Rollout:** the Caddyfile is reloaded by `rollout.sh` (`caddy reload`) instead of restarting the container.
