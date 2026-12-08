# ADR 0036: First production on one server in AWS Sydney, Neon in the same region

**Status:** Accepted · 2026-12-04 · defers the ECS/RDS target in [deployment-architecture.md](../../architecture/deployment-architecture.md)

## Context
- The roadmap's AWS target (ECS Fargate, RDS, ALB, WAF) costs roughly $250–400 a month. The business has no revenue yet and asked for the cheapest reasonable option.
- The new AWS account is on the **Free plan**. That plan locks the account to one region (Sydney, `ap-southeast-2`) and covers small instances plus $100 in credits. Other regions need a paid plan.
- The development database (Neon) is in Singapore. Every page makes many queries, so the app and its database must sit in the same region.

## Decision
- **Hosting:** one EC2 instance (Ubuntu 24.04, Free-Tier-eligible type chosen at launch) in Sydney.
  - Docker Compose runs three containers from one image: `web` (`next start`), `worker` (`tsx`, every queue) and **Caddy** (Let's Encrypt HTTPS, security headers).
  - The disk is encrypted with daily snapshots kept 7 days (Data Lifecycle Manager).
  - The public IP is fixed (Elastic IP).
  - Inbound access: 80/443 open to all; SSH only from the admin IP with a key.
- **Database:** a new Neon project, `acknowleg-prod`, on Postgres 18 in Sydney. The runtime role `agp_app` is created with SQL, so it cannot bypass RLS. Development stays on the Singapore project.
- **Deploys:** `infrastructure/single-server/deploy.sh` does the following:
  1. uploads the source;
  2. builds the image on the server;
  3. tags the previous image for rollback;
  4. runs `prisma migrate deploy` as the owner in a one-off container;
  5. starts web and worker;
  6. waits for `/api/health`.
- **Provisioning:** `provision.sh` is an idempotent AWS CLI script run in CloudShell. Its steps:
  - budget alerts;
  - key pair and security group;
  - instance, Elastic IP and snapshot policy.
- **Secrets:** only in `/opt/agp/.env.production` on the server (mode 600). The repository holds a template with no values.
- **Files:** a Docker volume is shared by web and worker (`STORAGE_DRIVER=local`). S3 comes with the larger setup.

## Consequences
- **Cost:** about $0 while Free plan credits last, then roughly $15–20 a month.
- **Latency:** about 130 ms round trip from India and 150–200 ms from the US. Upgrading the AWS plan allows moving to Singapore or Mumbai.
- **Single point of failure:** no automatic failover, and deploys restart the containers (seconds of downtime).
- **Backups:** Neon point-in-time restore for the database; disk snapshots for uploaded files.
- **Rate limits** are in memory, which is correct for one web process.
- **Moving to ECS/RDS later** changes only the infrastructure. The image, migrations and environment are the same.
- **Not done yet:**
  - The AWS account is still in verification, so the server isn't created.
  - Cloudflare (WAF and CDN) is not in front.
  - Centralized logs and alerting are missing; the logs are Docker's local rotated files.
