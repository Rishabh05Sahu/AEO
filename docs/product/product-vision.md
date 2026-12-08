# Product Vision — Statwide

_Product name: **Statwide** (chosen 2026-12-08, ADR 0044; before that "Acknowleg" and the working name "AI Growth Platform"). Package scope `@statwide`. Last updated 2026-12-08._

## Vision
Be the system of record and the system of action for how companies are discovered, described and recommended by AI answer engines — and for turning that visibility into pipeline and revenue.

## Problem
Buyers increasingly ask ChatGPT, Perplexity, Gemini, Claude, Copilot and Google's AI surfaces which product to choose. Marketing teams cannot see:
- what buyers ask and how often;
- whether, where and how their brand appears, and which competitors are recommended instead;
- which sources shape those answers;
- whether AI crawlers can reach and understand their site;
- whether AI describes their pricing, features and claims correctly;
- which actions improve the outcome, and whether AI discovery produces revenue.

Existing SEO tools measure blue-link rankings. Point AEO trackers show mention counts without evidence, provenance or a path to action.

## Target customer
**Initial:** established B2B SaaS companies, ~10–200 employees, with marketing/growth teams, existing websites and spend on SEO, content, ads or demand generation, selling in the US, UK, Canada and Europe.

**Supported by the architecture from day one:** multiple brands per organization, agencies managing client organizations, e-commerce/shopping visibility, enterprise controls, multiple industries, languages and regions. Core entities are generic; SaaS-specific capability (product graph, battlecards, pipeline attribution) is an extension, not a hard-coding.

## Positioning vs Profound
Profound is the benchmark for AI search intelligence. We target broad parity with its publicly documented capabilities — visibility, prompt volumes, citations, agent analytics, shopping, content and agents — and differentiate on:
1. **SaaS Product Intelligence Graph** — explains *why* an engine recommends a competitor.
2. **AI-to-Revenue Attribution** — direct, assisted and influenced, never blended.
3. **Buyer Journey Intelligence** and **landing-page conversion** for AI-referred visitors.
4. **Competitor battlecards** and **automated pricing/feature monitoring**.
5. **Claim Evidence Management** feeding FactCheck and content.
6. **Content experiment tracking** and, once validated, **predictive visibility**.
7. **A unified AI Growth Analyst** grounded in every module the user can access.

## Product principles
1. **Evidence-backed metrics.** Every number can be traced to the answer snapshots, citations, crawl events or CRM records it was computed from.
2. **Provenance honesty.** Data is labelled measured, licensed, customer-supplied, public or model-estimated, with source, collection date and confidence. API answers are never presented as consumer-product answers. We never invent search or conversation volume.
3. **Lawful collection.** No unauthorized access, CAPTCHA bypass or circumvention of access controls; provider terms are respected.
4. **Tenant safety first.** Authorization on the server, RLS in the database, isolation tests in CI.
5. **Humans approve customer-facing actions.** Publishing, campaign changes and outbound messages support drafts, previews and approvals; agents have allowlisted tools and budgets.
6. **Measure the action.** Recommendations become tasks; tasks link to the metrics they should move; results are measured.
7. **Cost discipline.** Every costly operation is metered and attributed to an organization; limits are configurable entitlements.
8. **Clean, modular engineering.** Small focused modules, shared domain logic, replaceable provider adapters.

## Success measures (product)
- Time from sign-up to first evidence-backed visibility result < 15 minutes (with a supported engine).
- ≥ 80% of dashboard metrics clickable through to source evidence.
- Zero cross-tenant data exposure incidents.
- Customers act on opportunities: share of opportunities converted to tasks; share of completed tasks with measured outcomes.
