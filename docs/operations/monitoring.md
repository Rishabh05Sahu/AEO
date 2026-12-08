# Monitoring

## Now (Phase 1)

| Signal | Implementation |
| --- | --- |
| Structured logs | pino JSON to stdout (pretty output in development). Bindings: `requestId`, `orgId`, `userId`, `jobRunId`, `queue`. Sensitive paths are redacted |
| Request correlation | `x-request-id` is accepted or generated, echoed in responses and errors, and propagated into jobs |
| Job visibility | `job_runs` table (status, attempts, error, duration); pg-boss queue state in the `pgboss` schema |
| Health | `GET /api/health` checks the process and a database round trip |

## Planned

| Stage | Addition |
| --- | --- |
| First AWS deploy | CloudWatch Logs (30-day retention), ECS/RDS metrics, ALB 5xx and latency alarms, RDS CPU/connections/storage alarms |
| Phase 2 | Queue metrics: depth, age of oldest job, failure rate, DLQ size per queue (emitted by workers as CloudWatch metrics). Provider error and latency rates per adapter. Usage and cost per org |
| Phase 3+ | OpenTelemetry traces (web → job → provider), a dashboard per module, SLOs (dashboard p95 < 1.5 s, monitoring freshness ≤ schedule + 1 h) |
| Security | Alerts on auth failure spikes, cross-tenant denial spikes, export volume, and new API keys |
| Error tracking | Evaluate Sentry (or CloudWatch-only) before GA |

## Alert routing

Initially: email and Slack via CloudWatch → SNS. Paging (PagerDuty/Opsgenie) only once customers are on paid plans.
