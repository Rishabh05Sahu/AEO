# ADR 0010 — Defer Redis, ClickHouse and a durable workflow engine

**Status:** Accepted · 2026-11-29

## Decision
Not introduced in Phase 1:
- **Redis / ElastiCache** — add for cross-instance rate limiting and hot caches once more than one web instance runs.
- **ClickHouse** — add when analytical queries over answer snapshots or crawler events exceed what partitioned Postgres plus rollup tables can serve within SLOs.
- **Durable workflows (Temporal / AWS Step Functions / Inngest)** — evaluate when the Agent Builder (Module I) starts; agent runs need step history, pause/resume and human approval.

## Consequences
The `JobQueue` and `StorageDriver` interfaces (and a future `RateLimiter`) let these be adopted without changing domain code.
