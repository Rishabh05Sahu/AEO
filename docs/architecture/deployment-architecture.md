# Deployment Architecture

Current state: **local development only**. AWS is the production target. Infrastructure is added when the application needs it ([ADR 0010](../decisions/architecture-decision-records/0010-defer-redis-clickhouse-temporal.md)).

## 1. Local

```mermaid
flowchart LR
  dev[Developer machine] --> web[pnpm dev: apps/web :3000]
  dev --> wk[pnpm dev: apps/workers]
  web --> pg[(Docker Compose<br/>postgres:18)]
  wk --> pg
  web --> fs[(./.data/storage<br/>local StorageDriver)]
  wk --> fs
```

- Postgres runs in Docker with an init script that creates the owner and `agp_app` roles. Migrations run as the owner; the app connects as `agp_app`.
- Queues are pg-boss in the same database (its own `pgboss` schema).
- See `docs/operations/local-development.md`.

## 2. AWS target

```mermaid
flowchart TB
  U[Users] --> CF[CloudFront + AWS WAF]
  CF --> ALB[Application Load Balancer]
  subgraph VPC
    subgraph Private app subnets
      WEB[ECS Fargate: web<br/>2+ tasks]
      WRK[ECS Fargate: workers<br/>services per queue group]
      MIG[ECS task: migrate<br/>one-off per deploy]
    end
    subgraph Private data subnets
      PROXY[RDS Proxy]
      RDS[(RDS PostgreSQL 18<br/>Multi-AZ in prod)]
      REDIS[(ElastiCache - later)]
    end
    NAT[NAT gateway / egress proxy]
  end
  ALB --> WEB
  WEB --> PROXY --> RDS
  WRK --> PROXY
  MIG --> RDS
  WEB --> S3[(S3: storage bucket)]
  WRK --> S3
  WRK --> NAT --> EXT[External providers]
  WEB --> SM[Secrets Manager]
  WRK --> SM
  SM --> KMS[KMS]
  WEB --> CW[CloudWatch logs / metrics]
  WRK --> CW
  WRK -.-> SQS[[SQS / EventBridge - later]]
```

| Component | Choice | Notes |
| --- | --- | --- |
| Compute | ECS Fargate | One image per app. Workers are split into services by `WORKER_QUEUES` |
| Database | RDS PostgreSQL 18 + RDS Proxy | The Proxy pools connections; transaction-local `set_config` remains safe |
| Object storage | S3 (SSE-KMS, block public access) | Signed URLs for downloads |
| Edge | CloudFront + WAF | Managed rule groups, rate-based rules, bot control on auth endpoints |
| Secrets | Secrets Manager | DB credentials, auth secret, provider keys; injected as ECS secrets |
| Encryption | KMS | RDS, S3, credential envelope encryption |
| Observability | CloudWatch Logs/Metrics/Alarms | OpenTelemetry traces later |
| Egress | NAT gateway; later an egress proxy for crawlers | Crawlers apply SSRF checks in code regardless |

## 3. Environments

| Env | Purpose | Cost posture |
| --- | --- | --- |
| `local` | Development | Docker only |
| `staging` | Pre-production verification, seeded non-customer data | Single-AZ RDS (small instance), 1 web task, 1 worker task, scheduled scale-to-zero outside hours, no NAT redundancy |
| `production` | Customers | Multi-AZ RDS, ≥2 web tasks, autoscaling workers, backups with PITR |

## 4. Terraform layout (planned)

```text
infrastructure/terraform/
  modules/
    network/      VPC, subnets, NAT, endpoints (S3, Secrets Manager)
    database/     RDS, RDS Proxy, parameter groups, roles bootstrap
    ecs-service/  reusable service (task def, autoscaling, logs)
    storage/      S3 buckets + policies
    edge/         CloudFront, WAF, ACM
    secrets/      Secrets Manager entries, KMS keys
  envs/
    staging/      main.tf, terraform.tfvars
    production/
```

Remote state lives in S3 with DynamoDB locking (or S3-native locking), with one state per environment.

## 5. Deploy pipeline (planned)

1. CI: install → typecheck → lint → unit/integration tests (Postgres service) → build.
2. Build Docker images (web, workers) and push them to ECR, tagged with the git SHA.
3. Run the `migrate` ECS task (`prisma migrate deploy` as the owner role). The deploy halts if it fails.
4. Roll out the workers, then web (ECS rolling deploy with circuit breaker and automatic rollback).
5. Run smoke checks on `/api/health`.

Migrations follow **expand/contract** ([database-design](../database/database-design.md#migrations)), so old and new code can run side by side during the rollout.
