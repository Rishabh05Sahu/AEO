# Deployment

The current production design is [ADR 0036](../decisions/architecture-decision-records/0036-single-server-deployment.md): one server in AWS Sydney running Docker Compose, with Neon in Sydney. The larger target is [deployment-architecture.md](../architecture/deployment-architecture.md).

## Current state (2026-12-04)

| Item | State |
| --- | --- |
| Production image (`Dockerfile`) | Built, and rehearsed locally: migrate container, web healthy with security headers, worker started |
| Server scripts (`infrastructure/single-server/`) | Written. Not yet run: the AWS account is still in verification |
| Neon `acknowleg-prod` (Sydney, Postgres 18) | Created, still empty. Waiting for its owner connection string |
| Domain `acknowleg.com` (GoDaddy) | Bought. DNS not set |
| Email (SMTP) | Provider not chosen yet. Production needs one for password reset and verification |

## First deployment, step by step

1. **AWS account verified.** In CloudShell (`ap-southeast-2`), upload `provision.sh`, `bootstrap.sh` and the deploy public key, then run:
   `bash provision.sh agp-deploy.pub <admin-ip> [budget-email]`.
   It prints `READY instance=… ip=…`.
2. **DNS (GoDaddy):** add `A app → <ip>`. For the public site, also add `A @ → <ip>` and `CNAME www → acknowleg.com` once Caddy serves the bare domain.
3. **Database:**
   1. Create `agp_app` on the Sydney project with SQL as `neondb_owner`: `CREATE ROLE agp_app LOGIN PASSWORD '…' NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE; GRANT CONNECT ON DATABASE neondb TO agp_app;`.
   2. Either run migrations, or copy the development data with `pg_dump` and `pg_restore` (roles first). The app keeps working with copied integration credentials only if `SECRETS_ENCRYPTION_KEY` is the same.
   3. When copying, mark existing users verified (`UPDATE users SET email_verified = true`) before turning on `AUTH_REQUIRE_EMAIL_VERIFICATION`.
4. **Server files:**
   - `/opt/agp/.env.production`, from `env.production.example`, mode 600;
   - `/opt/agp/compose.env` containing `APP_DOMAIN=app.acknowleg.com`.
5. **Deploy:** `infrastructure/single-server/deploy.sh <ip>`. It migrates, starts web, worker and Caddy, and waits for health.
6. **Smoke test:**
   - `https://app.acknowleg.com/api/health`;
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
