# Queue and Background Job Architecture

Related: [ADR 0008](../decisions/architecture-decision-records/0008-pg-boss-job-queue.md), [ADR 0010](../decisions/architecture-decision-records/0010-defer-redis-clickhouse-temporal.md).

## 1. Components

```mermaid
flowchart LR
  P[Producer<br/>web / worker / cron] -->|enqueue| JQ[JobQueue interface<br/>@acknowleg/jobs]
  JQ --> PGB[PgBossQueue<br/>Phase 1]
  JQ -.-> SQSQ[SqsQueue<br/>later]
  JQ --> JR[(job_runs<br/>tenant-visible status)]
  PGB --> W[Workers<br/>handler registry]
  W --> JR
  W --> UE[(usage_events)]
  PGB --> DLQ[dead-letter queue per job]
```

- **`JobQueue`** is backend-agnostic: `enqueue`, `registerHandler`, `start`, `stop`.
- **`job_runs`** is the user-facing record: status, progress, error, attempts and cost. Queue-internal tables are not user-facing.

## 2. Job definition contract

```ts
interface JobDefinition<TPayload> {
  name: string;                       // "answer.capture"
  schema: ZodType<TPayload>;          // validated on enqueue AND on handle
  retry: { limit: number; delaySeconds: number; backoff: boolean } | "none";
  timeoutSeconds: number;
  priority?: number;                  // higher first
  idempotencyKey?: (p: TPayload) => string;  // → pg-boss singletonKey
  deadLetter?: boolean;               // default true when retry !== "none"
}
```

Every enqueued job carries `{ jobRunId, organizationId, requestedByUserId?, payload }`.

| Field | Where |
| --- | --- |
| Unique job ID | `job_runs.id` (uuidv7); the queue id is stored as `queue_job_id` |
| Tenant ownership | `job_runs.organization_id`; the handler runs inside `withTenant` |
| Input validation | Zod on enqueue and again on handle (payloads may come from older versions) |
| Idempotency | Singleton key on the queue and a unique constraint on the domain record |
| Retry / max attempts | Definition `retry`; attempts are counted on `job_runs.attempts` |
| Timeout | pg-boss `expireInSeconds`; handlers also pass an `AbortSignal` to providers |
| Status | `queued → running → succeeded / failed / cancelled` |
| Progress | `job_runs.progress` (0–100) plus an optional `progress_detail` JSON |
| Error details | `job_runs.error_code`, `error_message` (sanitized; no secrets or raw payloads) |
| Dead letter | `<name>.dlq`; inspected via ops tooling, replayable |
| Usage metering | Handlers emit `usage_events` (units, cost estimate, provider) |

### Error classification
Handlers throw classified `AppError`s:
- `RetryableError` (timeouts, 429, 5xx) → retry with backoff.
- `PermanentError` (validation, 4xx auth, entitlement) → fail immediately, no retry.
- Unknown errors → treated as retryable up to the limit, then dead-lettered.

## 3. Queue catalogue

| # | Responsibility | Queue(s) | Retry | Idempotency key | Notes |
| --- | --- | --- | --- | --- | --- |
| 1 | Prompt monitoring | `monitoring.schedule` (cron) | 3 | `org:window` | Fans out capture jobs within quota |
| 2 | Answer capture | `answer.capture` | 3, backoff | `prompt:engine:locale:window` | Per-provider concurrency caps |
| 3 | Citation extraction | `answer.normalize` | 5 | `snapshot` | Pure transform; safe to retry |
| 4 | Website crawling | `crawl.plan`, `crawl.fetch` | 3 | `site:run`, `url:run` | Per-host concurrency, SSRF-safe fetcher |
| 5 | Crawler-log ingestion | `logs.ingest`, `logs.parse` | 5 | `integration:batch` | Batches stored raw first |
| 6 | AI analysis | `analysis.*` (sentiment, topics, factcheck) | 3 | `subject:analysis:version` | Token budgets per org |
| 7 | Embeddings | `embeddings.generate` | 5 | `chunk:model` | Batched, cached by content hash |
| 8 | Content generation | `content.generate` | 2 | `brief:version` | Creates drafts only |
| 9 | Integration sync | `sync.<provider>` | 5 | `integration:cursor` | Cursor-based, rate-limit aware |
| 10 | Reporting | `reports.render`, `reports.deliver` | 3 / **none** | `report:period` | Delivery is non-idempotent |
| 11 | Agent execution | `agent.step` | per node | `run:step` | Approval gates; budgets |
| 12 | Billing usage aggregation | `usage.rollup` (cron) | 5 | `org:period` | Upsert-based |
| — | Content publishing | `content.publish` | **none** | `version:target` | Non-idempotent; manual retry |
| — | Advertising changes | `ads.apply-change` | **none** | `change_request` | Requires approval + write scope |

## 4. Priorities and concurrency

- **Priority bands:** interactive user-triggered (`10`) > scheduled monitoring (`5`) > backfills/bulk (`1`).
- **Concurrency** is set per job definition (`concurrency`, mapped to pg-boss `localConcurrency`, `batchSize: 1`) and per provider via a token-bucket limiter. The limiter is in-process in Phase 1 and moves to Redis when there are multiple worker instances.
- **Per-organization fairness:** fan-out jobs enqueue at most N items per org per tick; large orgs are spread across ticks. Entitlements cap totals.
- **Worker pools:** `WORKER_QUEUES=answer.*,analysis.*` lets one image run as separate ECS services, so browser-heavy or crawl-heavy pools scale independently.

## 5. Non-idempotent actions

Actions with external side effects (publish, send email/Slack, change ad campaigns, write to a CRM):
1. Use `retry: "none"`.
2. Use a domain record (`publishing_jobs`, `ad_change_requests`) with a unique idempotency key. The handler checks it for a prior success before acting.
3. Record the provider's response (external id, revision) before marking success.
4. On ambiguous failure (timeout after send), mark `needs_reconciliation` and query the provider instead of resending.

## 6. Scheduled jobs

- Registered by the workers app at startup via pg-boss `schedule(name, cron, data)`.
- Schedules are **global** ticks that fan out per org. Per-org cadence lives in DB settings, not in cron rows, which avoids thousands of cron entries.
- All cron expressions are in UTC.

## 7. Domain events (planned)

```mermaid
flowchart LR
  S[Service tx] -->|INSERT state + INSERT domain_events| DB[(Postgres)]
  RELAY[outbox relay job] -->|poll unpublished| DB
  RELAY --> Q[pg-boss topics]
  RELAY -.-> EB[EventBridge - later]
  Q --> C1[consumer A]
  Q --> C2[consumer B]
```

- Transactional outbox: the event row is written in the same transaction as the state change, so there are no lost or phantom events.
- Consumers are idempotent (they dedupe on `event_id`).
- EventBridge is adopted when cross-service or external consumers exist.

## 8. pg-boss → SQS migration path

1. Implement `SqsJobQueue` behind `JobQueue`. Map retry to the visibility timeout plus redrive policy (DLQ), and the singleton key to a dedupe record in Postgres (SQS FIFO dedupe has a 5-minute window, which is not enough).
2. Move one queue family at a time via configuration (`QUEUE_BACKEND_<family>=sqs`).
3. Scheduling moves to EventBridge Scheduler, which enqueues the same fan-out jobs.
4. `job_runs` stays unchanged, so the UI is unaffected.
