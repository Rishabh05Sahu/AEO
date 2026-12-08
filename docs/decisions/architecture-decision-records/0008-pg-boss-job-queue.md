# ADR 0008 — pg-boss behind a JobQueue interface; SQS later

**Status:** Accepted · 2026-11-29

## Decision
- `packages/jobs` defines typed job definitions (name, Zod payload schema, retry policy, timeout, idempotency) and a `JobQueue` interface.
- The first implementation uses **pg-boss** (Postgres-backed). It needs no extra infrastructure locally or in early production and provides durability, retries with backoff, dead-letter queues, singleton keys for deduplication and cron scheduling.
- A tenant-owned `job_runs` table records user-visible status, progress, errors and cost attribution, independent of the queue backend.
- An SQS implementation will be added on AWS when queue volume or isolation requires it; handlers do not change.
- Non-idempotent jobs (publishing, advertising changes) declare no automatic retries or must check an idempotency key in the handler.

## Alternatives
BullMQ (requires Redis now), SQS only (no local story), Temporal (deferred to the agent module, ADR 0010).
