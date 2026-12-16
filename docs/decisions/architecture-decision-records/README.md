# Architecture Decision Records

Each ADR records one meaningful decision: context, decision, alternatives, consequences.
Status values: Proposed · Accepted · Superseded (link the replacement).

| ADR | Title | Status |
| --- | --- | --- |
| [0001](0001-modular-monolith-and-workers.md) | Modular monolith + independently scalable workers | Accepted |
| [0002](0002-monorepo-pnpm-turborepo.md) | pnpm workspaces + Turborepo monorepo | Accepted |
| [0003](0003-typescript-6-not-7.md) | TypeScript 6.0 (not 7.x) | Accepted |
| [0004](0004-postgres-prisma-7.md) | PostgreSQL 18 + Prisma 7 with the pg driver adapter | Accepted |
| [0005](0005-row-level-security.md) | Tenant isolation via PostgreSQL RLS with transaction-local context | Accepted |
| [0006](0006-better-auth-own-tenancy.md) | Better Auth for identity, own tables for organizations and memberships | Accepted |
| [0007](0007-code-defined-roles.md) | Code-defined roles and permissions (custom roles later) | Accepted |
| [0008](0008-pg-boss-job-queue.md) | pg-boss behind a JobQueue interface; SQS later | Accepted |
| [0009](0009-answer-engine-adapters.md) | Answer-engine provider adapters with explicit collection method | Accepted |
| [0010](0010-defer-redis-clickhouse-temporal.md) | Defer Redis, ClickHouse and durable workflow engine | Accepted |
| [0011](0011-outbound-fetch-policy.md) | Outbound fetch policy (SSRF protection) for customer-supplied URLs | Accepted |
| [0012](0012-gemini-without-search-grounding.md) | Gemini as a "model knowledge" engine, without Google Search grounding (terms of service) | Accepted |
| [0013](0013-sentiment-with-cited-segments.md) | Sentiment is model-estimated and cites numbered answer segments | Accepted |
| [0014](0014-prompt-topics-embeddings.md) | Prompt topics: cached embeddings, deterministic average-linkage grouping, human edits win | Accepted |
| [0015](0015-competitor-page-monitoring.md) | Competitor page monitoring: robots-respecting fetches, text snapshots, order-insensitive line diffs | Accepted |
| [0016](0016-competitor-pricing-extraction.md) | Competitor pricing: the model cites page lines, code reads the prices | Accepted |
| [0017](0017-competitor-discovery.md) | Competitor discovery from stored answers: measured counts, verified names, estimated "competes" | Accepted |
| [0018](0018-competitor-features-integrations.md) | Competitor features and integrations: cited lines, literal integration matrix | Accepted |
| [0019](0019-feature-comparison.md) | Feature comparison: competitor features grouped by meaning, shown in their own words | Accepted |
| [0020](0020-battlecards.md) | Battlecards: code builds the evidence, the model writes cited bullets, code verifies every bullet | Accepted |
| [0021](0021-access-log-analytics.md) | AI crawler and AI referral analytics from uploaded access logs: aggregates only, IP-range verification | Accepted |
| [0022](0022-factcheck.md) | FactCheck: brand claims, model judgements verified by code, deduplicated prioritized issues | Accepted |
| [0023](0023-content-studio.md) | Content Studio: evidence-grounded drafts, versioned review, idempotent WordPress publishing | Accepted |
| [0024](0024-opportunities-projects.md) | Opportunities from rule-based detectors; projects whose results reuse the baseline's metric definition | Accepted |
| [0025](0025-ai-analyst.md) | AI Marketing Analyst: planned read-only tools, cited answers verified by code, injection defenses | Accepted |
| [0026](0026-workflow-engine.md) | Workflow engine: a Postgres state machine driven by pg-boss, one checkpointed step per job | Accepted |
| [0027](0027-sheets-skills.md) | Sheets with AI columns: per-row cells with input hashes, batched runs, budget halts; versioned skills | Accepted |
| [0028](0028-advertising.md) | Advertising: report imports today, rule-based recommendations, approval-gated changes executed at most once | Accepted |
| [0029](0029-shopify.md) | Shopify: one public app with OAuth, blog-article publishing and catalog sync | Accepted |
| [0030](0030-revenue-attribution.md) | Revenue attribution: first-party tracking, CRM exports, ai-touch-v1 direct/assisted/influenced | Accepted |
| [0031](0031-shopping-visibility.md) | Shopping visibility: catalog products in collected answers, price accuracy, listing health | Accepted |
| [0032](0032-public-api-mcp.md) | Public API and MCP: scoped keys acting as their creator, one authorization path | Accepted |
| [0033](0033-webhooks-idempotency.md) | Webhooks through a transactional outbox; idempotency keys claimed before running | Accepted |
| [0034](0034-stripe-billing.md) | Stripe billing: hosted Checkout and portal, plan on the billing account, limits resolved at read | Superseded in part by 0035 |
| [0035](0035-paddle-billing.md) | Billing through Paddle (merchant of record) instead of Stripe | Accepted |
| [0036](0036-single-server-deployment.md) | First production on one server in AWS Sydney, Neon in the same region | Accepted |
| [0037](0037-product-name-acknowleg.md) | Product named Acknowleg; package scope `@acknowleg`; internal `agp_` identifiers kept | Superseded by 0044 |
| [0044](0044-product-name-statwide.md) | Product renamed Statwide; package scope `@statwide` | Accepted |
| [0045](0045-store-orders-and-ai-ads.md) | Store orders attributed to AI assistants; AI ads kept apart from organic AI | Accepted |
| [0046](0046-claude-and-perplexity-engines.md) | Claude and Perplexity as monitored answer engines | Accepted |
| [0047](0047-postgres-on-the-server.md) | Production Postgres on the application server | Accepted |
| [0048](0048-agency-report-domains.md) | Agency report domains with on-demand TLS | Accepted |
| [0038](0038-competitor-ad-research-and-ai-ad-copy.md) | Competitor ad research (Meta Ad Library EU/UK + manual capture) and verified AI ad copy, draft-only | Accepted |
| [0039](0039-lead-capture.md) | Lead capture from the brand's website through the tracking script, labelled by AI involvement | Accepted |
| [0040](0040-channel-results.md) | Results by source: visits, leads and ad spend in one table, never blended across currencies | Accepted |
| [0041](0041-hubspot-lead-push.md) | Push website leads to HubSpot as contacts (optional write scope) | Accepted |
| [0042](0042-website-sales-assistant.md) | Website sales assistant that answers only from verified facts | Accepted |
| [0043](0043-meta-ads-integration.md) | Meta ads integration: spend sync, budget changes, Conversions API, Lead Ads, audiences | Accepted |
