# Data Flows

End-to-end flows for the main workloads. Phase 1 implements the request and job plumbing; the module flows below are the target designs, and each will be updated as its module is built.

## 1. Prompt monitoring run (Module A/B — Phase 2)

```mermaid
sequenceDiagram
  autonumber
  participant C as Cron (pg-boss)
  participant M as monitoring.schedule handler
  participant Q as Queue
  participant R as answer.capture handler
  participant A as AnswerEngineAdapter
  participant S as Object storage
  participant P as Postgres
  participant N as answer.normalize handler
  participant G as metrics.rollup handler

  C->>M: tick (hourly)
  M->>P: find prompts due (per org schedule, entitlement, quota)
  M->>Q: enqueue answer.capture per (prompt, engine, locale)<br/>singletonKey = promptId:engine:locale:window
  Q->>R: deliver
  R->>A: runPrompt(input) (timeout, rate limit)
  A-->>R: RawAnswer + collection method
  R->>S: put raw/{orgId}/{yyyy}/{mm}/{runId}.json
  R->>P: prompt_runs + answer_snapshots (raw_ref, method, model, locale)
  R->>Q: enqueue answer.normalize
  Q->>N: deliver
  N->>A: normalizeAnswer(raw)
  N->>P: brand_mentions, citations, sentiment_results (tenant tx)
  N->>Q: enqueue metrics.rollup (debounced per org/day)
  Q->>G: deliver
  G->>P: upsert daily visibility rollups (share of voice, position, citation counts)
```

Guarantees:
- **Deduplication.** The singleton key prevents duplicate executions inside one window, and unique `(prompt_id, engine, locale, window_start)` on `prompt_runs` backs it up.
- **Evidence.** Every rollup cell can be traced to the snapshots behind it, and every snapshot to its raw payload.
- **Honesty.** Snapshots captured via `api_model` are labelled as API responses, never as consumer answers.
- **Cost.** Every adapter call records a `usage_events` row (tokens, provider cost estimate, orgId).

## 2. Website crawl (Module E — Phase 4)

1. User adds a website, or a schedule fires → `crawl.plan` job: fetch robots.txt and sitemaps, enumerate URLs and diff them against the `pages` inventory.
2. `crawl.fetch` jobs, batched per host with per-host concurrency (default 2) and a crawl-delay that respects robots.txt.
3. **Every fetch goes through the safe fetcher**: resolve DNS, reject private, loopback, link-local and metadata ranges, re-check after redirects, enforce size and time limits.
4. HTML and response headers go to object storage (`page_snapshots.raw_ref`). Extracted text, title, headings, schema.org and links go to Postgres.
5. Unchanged content-hash pages skip analysis (cache).
6. `page.audit` jobs compute technical/AI-accessibility findings → `page_audits`.
7. Optional JS rendering runs in a sandboxed headless browser on an isolated worker pool.

## 3. CDN / hosting log ingestion (Module D — Phase 4)

```mermaid
flowchart LR
  CF[Cloudflare Logpush / Fastly / Vercel drains / S3 logs] -->|push or pull| IN[ingest endpoint or sync job]
  IN --> RAW[(object storage<br/>raw log batches)]
  RAW --> PARSE[logs.parse job]
  PARSE --> CLS[classify agent:<br/>UA match + verified IP ranges / reverse DNS]
  CLS --> EV[(crawler_events<br/>partitioned by day)]
  EV --> ROLL[crawler rollups per url/agent/day]
  ROLL --> UI[Crawler Analytics]
```

- Unverified user agents are stored as `claimed`, never as `verified`.
- Crawler events do not imply indexing or citation. They are joined only for display.
- Push endpoints authenticate with per-integration secrets and are rate-limited per org.

## 4. Content publish with approval (Module H — Phase 7)

```mermaid
stateDiagram-v2
  [*] --> draft
  draft --> in_review: submit
  in_review --> changes_requested: reviewer
  changes_requested --> draft
  in_review --> approved: approver (content:approve)
  approved --> scheduled: schedule
  approved --> publishing: publish now
  scheduled --> publishing: time reached
  publishing --> published: CMS ok (record external id + revision)
  publishing --> publish_failed: CMS error
  publish_failed --> publishing: manual retry (same idempotency key)
  published --> rolled_back: rollback (if CMS supports revisions)
```

- `content.publish` is **non-idempotent**. It runs with no automatic retry, carries an idempotency key, and checks `publishing_jobs` for a prior success before calling the CMS.
- The preview is rendered from the exact `document_version` that gets published.

## 5. Agent run (Module I — Phase 8)

1. A trigger (manual, schedule, event, webhook) creates a `workflow_run` pinned to a `workflow_version`.
2. The run executes node by node. Each node produces a `workflow_step` with its input, output and status; tool calls produce `agent_tool_calls` rows.
3. Tools come from an **allowlist** declared on the agent version. Each tool checks the run's tenant context and permissions.
4. Model input wraps external content as data (delimited, labelled untrusted). Model output is parsed with Zod schemas.
5. A sensitive action (publish, send email, modify a campaign) creates an `approval_request` and suspends the run. Approval resumes it.
6. Budgets (max steps, tokens, cost, wall time) are enforced per run and per org. Exceeding them fails the run with a clear reason.
7. Engine: pg-boss step jobs first. A durable workflow engine replaces them when pause/resume requirements demand it ([ADR 0010](../decisions/architecture-decision-records/0010-defer-redis-clickhouse-temporal.md)).

## 6. Revenue attribution (Module K — Phase 12, ADR 0030)

First-party script `/t.js` → `POST /api/t` (site key, allowed hosts) → classified `tracked_sessions` (channels-v1) → visitors joined to CRM `revenue_contacts`/`revenue_deals` on a salted email hash → `attribution_facts` typed `direct | assisted | influenced` (model ai-touch-v1, lookback window, evidence). These types are never merged into a single number.
