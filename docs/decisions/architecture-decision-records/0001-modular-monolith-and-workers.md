# ADR 0001 — Modular monolith + independently scalable workers

**Status:** Accepted · 2026-11-29

## Context
The product spans ~12 modules (visibility, prompts, competitors, crawler analytics, content, agents, advertising, revenue…).
Many workloads are long-running (answer collection, crawling, log ingestion, agent runs). The team is small and traffic is unknown.

## Decision
- One **domain layer** (`packages/domain`) organised by business module, framework-independent.
- One **Next.js app** (`apps/web`) for UI, auth and application APIs; it creates jobs and reads their status but never runs long work.
- One **workers app** (`apps/workers`) that consumes queues; deployable as several ECS services by queue subset (`WORKER_QUEUES` env).
- Modules talk through domain services and domain events, never through each other's tables.

## Alternatives
- **Microservices from day one** — rejected: operational cost, distributed transactions, no evidence of need.
- **Everything in Next.js route handlers** — rejected: request lifecycles cannot host crawls, browser automation or agent runs.

## Consequences
- A module can be extracted into a service later because its boundary (service + repository + events) already exists.
- Workers and web share the same Prisma schema and tenant-context helper, so isolation rules are identical.
