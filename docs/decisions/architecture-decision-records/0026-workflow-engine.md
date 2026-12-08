# ADR 0026 — Workflow engine: a Postgres state machine driven by pg-boss, one checkpointed step per job

**Status:** Accepted · 2026-12-02 (resolves the deferral in ADR 0010)

## Context
Agent workflows (Module I, AGT-25..51) need:
- step-level history;
- pause and resume;
- human approval that can wait for days;
- budgets;
- no repeated side effects after a crash.

The candidates were Temporal (self-hosted or Cloud), AWS Step Functions, Inngest, and a Postgres-backed state machine on the pg-boss queue we already run.

## Options
| Option | For | Against |
|---|---|---|
| Temporal | Mature durable execution, deterministic replay | A new cluster (or vendor) to operate and secure. Workflow code must be deterministic, which conflicts with calling our tenant-scoped services directly. Its state lives outside Postgres, so RLS can't protect it and it can't be joined with tenant data. |
| AWS Step Functions | Managed, durable, visual | AWS-only, which blocks local development and tests. Every task needs a Lambda or worker callback. Its state also lives outside the tenant database. |
| Inngest | Simple developer experience for step functions | A hosted dependency, or an extra self-hosted server. Data leaves our database. |
| **Postgres state machine on pg-boss** | No new infrastructure. Run and step rows are tenant rows under RLS, written in the same transactions as the effects they record. It is testable with the existing integration harness, and pg-boss already gives us retries, singleton keys and scheduling. | We own the engine code. Throughput is bounded by Postgres, which is fine at our scale (thousands of runs a day, not millions). |

## Decision
Use a **Postgres state machine**:
- **Workflows are versioned JSON graphs** validated by Zod. A run is pinned to the version it started on.
- **One job per step:** job `workflows.advance` loads the run, finds the next node from its last completed step, executes that one node, records the step (input, output, duration, model calls, status), then enqueues the next advance. Every step is therefore a checkpoint: a crash or pause loses at most the step in flight.
- **No repeated side effects:**
  - A step already marked succeeded is never executed again.
  - A side-effecting step found "running" after a crash is **not** retried automatically. It is marked failed with "needs manual retry".
  - Effects carry an idempotency key derived from (run, node).
- **Waiting is state, not a sleeping process.**
  - An approval node creates an approval request and sets the run to `waiting_approval`; the decision enqueues the next advance.
  - Pause sets `paused`, and advance stops at the next checkpoint; resume enqueues it again.
- **Budgets** (steps, model calls, wall-clock time) are checked before each step. Exceeding one ends the run as `limit_reached`.
- **Schedules** use the same dispatcher pattern as monitoring: a scheduler-context read of due workflows, a claim in tenant context, then enqueue.

## Consequences
- **Reversible:** the engine sits behind the `advance` job and the run/step tables. Moving to Temporal later means replacing the advance loop, not the workflow schema, the history or the UI.
- **What we must test ourselves:**
  - no re-execution after pause, resume or crash;
  - approvals can't be bypassed;
  - budget limits;
  - concurrent advances. These are serialized with a row lock on the run and a pg-boss singleton key per run.
