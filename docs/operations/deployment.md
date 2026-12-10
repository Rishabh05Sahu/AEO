# Deployment

The current production design is [ADR 0036](../decisions/architecture-decision-records/0036-single-server-deployment.md): one server running Docker Compose (now AWS Mumbai), with Neon (now Singapore). The larger target is [deployment-architecture.md](../architecture/deployment-architecture.md).

## Current state (2026-12-08)

The server moved from AWS Sydney to an existing, separate AWS account in **Mumbai** (`ap-south-1`); the Sydney Free-plan project could not be used. The database moved to **Neon Singapore**, the closest Neon region to Mumbai (about 60 ms). Everything else in ADR 0036 stands.

| Item | State |
| --- | --- |
| Production image (`Dockerfile`) | Built, and rehearsed locally: migrate container, web healthy with security headers, worker started |
| Server | **Running**: `i-0be1753fc78ec2f15`, `m7i-flex.large` (2 vCPU, 8 GB), Elastic IP `15.252.26.28`, `ap-south-1`. First deploy 2026-12-08: web healthy, worker and Caddy up, pages render against Neon. The account also hosts another product, so every resource is named or tagged `agp-prod` / `backup=agp-daily` and nothing existing is touched. The cost of the instance type depends on the account's free-tier status (to confirm) |
| Neon `statwide-prod` (Singapore, Postgres 18) | **Ready**: role `agp_app` (no RLS bypass), 43 migrations applied, 105 tables (100 with RLS) |
| Server settings | Generated outside the repository in `~/.statwide/env.production` and `~/.statwide/compose.env`, with fresh `BETTER_AUTH_SECRET` and `SECRETS_ENCRYPTION_KEY` |
| Domain | **Live**: `https://aeo.statwide.com` (Cloudflare DNS `A aeo → 15.252.26.28`, DNS only so Caddy can get its certificate). Let's Encrypt certificate issued 2026-12-08 and renewed automatically. HSTS and CSP headers are on |
| External services (2026-12-08) | **Meta:** production callback added (validated by Meta), app domain `statwide.com`, privacy and terms URLs. The Page webhook `https://aeo.statwide.com/api/integrations/meta/webhook` is verified and subscribed to `leadgen`, and Meta's sample delivery succeeded. A wrong verify token gets 403. Until the app is published, Meta sends only test leads. **Paddle sandbox:** webhook destination `https://aeo.statwide.com/api/integrations/paddle/webhooks` (9 `subscription.*` events, platform and simulation). Its secret is on the server: a signed simulation returned 200, an unsigned request 400. **Shopify:** version `statwide-2` is active (released 2026-12-08), with the name Statwide, app URL `https://aeo.statwide.com` and redirects `https://aeo.statwide.com/api/integrations/shopify/callback` and `http://localhost:3100/...`. **HubSpot:** build #3 of project `agp-crm-sync` was deployed to developer account 248241991 on 2026-12-08, with the live redirect `https://aeo.statwide.com/api/integrations/hubspot/callback`, the name Statwide and real support links |
| Email (SMTP) | Provider not chosen. Until then `AUTH_REQUIRE_EMAIL_VERIFICATION=off` |

## First deployment, step by step

1. **Server.** In CloudShell (`ap-south-1`), upload `provision.sh`, `bootstrap.sh` and the deploy public key (`~/.ssh/statwide_deploy.pub`), then run:
   `AWS_REGION=ap-south-1 bash provision.sh key.pub <admin-ip> [budget-email]`.
   It prints `READY instance=… ip=…`.
2. **DNS (GoDaddy):** add `A app → <ip>`. For the public site, also add `A @ → <ip>` and `CNAME www → statwide.com` once Caddy serves the bare domain.
3. **Database:**
   1. Create `agp_app` on the production project with SQL as `neondb_owner`: `CREATE ROLE agp_app LOGIN PASSWORD '…' NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE; GRANT CONNECT ON DATABASE neondb TO agp_app;`.
   2. Either run migrations, or copy the development data with `pg_dump` and `pg_restore` (roles first). The app keeps working with copied integration credentials only if `SECRETS_ENCRYPTION_KEY` is the same.
   3. When copying, mark existing users verified (`UPDATE users SET email_verified = true`) before turning on `AUTH_REQUIRE_EMAIL_VERIFICATION`.
4. **Server files:**
   - `/opt/agp/.env.production`, from `env.production.example`, mode 600;
   - `/opt/agp/compose.env` containing `APP_DOMAIN=aeo.statwide.com`.
5. **Deploy:** `infrastructure/single-server/deploy.sh <ip>`. It uploads the source (checksum-verified, retried), then starts `rollout.sh` **on the server, detached** from the SSH session: build, migrate (retried while Neon wakes), start web, worker and Caddy, wait for health, prune build cache above 3 GB. `deploy.sh` follows the server log (`/opt/agp/deploys/<id>.log`) with short retried SSH calls, so a dropped connection never interrupts a deploy. A lock lets only one rollout run at a time. If the migration fails, the running containers are left untouched.
6. **Smoke test:**
   - `https://aeo.statwide.com/api/health`;
   - sign-up, then the verification email;
   - password reset;
   - a Paddle sandbox checkout (confirms the content security policy allows Paddle);
   - one monitoring run.
7. **Update external settings to the HTTPS address:**
   - Shopify and HubSpot app redirect URLs;
   - the Paddle default payment link and webhook destination (then set `PADDLE_WEBHOOK_SECRET`);
   - the Paddle website approval.

## Routine operations

| Task | How |
| --- | --- |
| Deploy | `deploy.sh <ip>`. The previous image is kept as `agp:previous` |
| Roll back | `ssh` in, then `docker tag agp:previous agp:current && docker compose --env-file compose.env -f compose.yml up -d web worker` (migrations are expand/contract, so the old image runs on the new schema) |
| Logs | `docker compose --env-file compose.env -f compose.yml logs -f web worker` (rotated, 5 × 20 MB per container) |
| Restore the database | Neon point-in-time restore of the `production` branch (free plan keeps a short history) |
| Restore files | Create a volume from the newest daily snapshot (7 kept) |
| Rotate a secret | Edit `.env.production`, then `docker compose … up -d web worker` |

## Not yet

- Cloudflare in front (WAF, CDN).
- Centralized logs and uptime alerting.
- CI-driven deploys.
- The ECS/RDS layout.
- A restore drill and a load test (both need the deployed system).
