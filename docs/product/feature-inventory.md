# Feature Inventory — Summary

_Last updated 2026-12-04 (statuses synced with milestones 29–34; product renamed Acknowleg, ADR 0037)._

**Single source of truth:** per-feature rows (ID, feature, status, phase, complexity, dependencies, data source) and per-group specifications live in the module files under [`prd/`](prd/). This file only summarizes them. When a status changes, update the module file first, then the counts here.

## Status legend
Not planned · Planned · In development · **Implemented** (working behaviour, not UI scaffolding) · **Partial** (part of the feature built and tested; the status cell says what is missing) · Tested · Production-ready · Blocked. Full definitions: [master-prd.md §6](master-prd.md#6-status-legend).

## Summary by module

| Module | File | Features | Not planned | Planned | In dev | Implemented | Partial | Tested | Prod-ready | Blocked | Phase range |
| --- | --- | --: | --: | --: | --: | --: | --: | --: | --: | --: | --- |
| PLT Platform foundation | [platform-foundation.md](prd/platform-foundation.md) | 30 | 0 | 10 | 0 | 2 | 0 | 18 | 0 | 0 | 1–15 |
| VIS A — AI Visibility | [module-a-visibility.md](prd/module-a-visibility.md) | 37 | 0 | 18 | 0 | 0 | 0 | 18 | 0 | 1 | 2–12 |
| PRM B — Prompt & Demand | [module-b-prompts-demand.md](prd/module-b-prompts-demand.md) | 23 | 0 | 20 | 0 | 0 | 0 | 3 | 0 | 0 | 2–3 |
| CMP C — Competitors | [module-c-competitors.md](prd/module-c-competitors.md) | 29 | 0 | 13 | 0 | 0 | 4 | 12 | 0 | 0 | 2–4 |
| CRW D — Agent Analytics | [module-d-agent-analytics.md](prd/module-d-agent-analytics.md) | 32 | 0 | 20 | 1 | 0 | 3 | 7 | 0 | 1 | 1–5 |
| PGS E — Pages | [module-e-pages.md](prd/module-e-pages.md) | 25 | 0 | 21 | 0 | 0 | 2 | 2 | 0 | 0 | 5 |
| FCT F — FactCheck | [module-f-factcheck.md](prd/module-f-factcheck.md) | 26 | 0 | 14 | 0 | 0 | 6 | 6 | 0 | 0 | 6 |
| SHP G — Shopping | [module-g-shopping.md](prd/module-g-shopping.md) | 15 | 0 | 7 | 0 | 0 | 6 | 2 | 0 | 0 | 4, 13 |
| CNT H — Content Studio | [module-h-content-studio.md](prd/module-h-content-studio.md) | 47 | 0 | 25 | 0 | 0 | 9 | 13 | 0 | 0 | 7–10 |
| AGT I — AI Marketer & Agents | [module-i-ai-marketer-agents.md](prd/module-i-ai-marketer-agents.md) | 51 | 0 | 6 | 0 | 0 | 6 | 33 | 0 | 6 | 8–9 |
| COL J — Sheets, Skills, Collaboration | [module-j-sheets-skills-collaboration.md](prd/module-j-sheets-skills-collaboration.md) | 28 (3 tracked under PLT) | 0 | 17 | 0 | 0 | 1 | 7 | 0 | 0 | 1–15 |
| ADV K — Advertising | [module-k-advertising-revenue.md](prd/module-k-advertising-revenue.md) | 21 | 0 | 2 | 0 | 0 | 5 | 13 | 0 | 1 | 11 |
| REV K — Revenue | [module-k-advertising-revenue.md](prd/module-k-advertising-revenue.md) | 20 | 0 | 7 | 0 | 0 | 3 | 10 | 0 | 0 | 5, 12 |
| API L — API, MCP, Enterprise | [module-l-api-mcp-enterprise.md](prd/module-l-api-mcp-enterprise.md) | 22 | 0 | 13 | 0 | 0 | 1 | 8 | 0 | 0 | 1–15 |
| DIF Differentiators & graph | [differentiators.md](prd/differentiators.md) | 11 | 0 | 9 | 0 | 0 | 0 | 2 | 0 | 0 | 2–12+ |
| **Total** | | **414** | **0** | **202** | **1** | **2** | **46** | **154** | **0** | **9** | |

\* COL-18 (team members), COL-19 (multiple brands) and COL-21 (organization roles) are tracked as PLT-04, PLT-08 and PLT-05 to avoid double counting.

Counts are computed from the ID rows in each module file. **Total: 417 feature rows**, 414 counted (3 COL rows are tracked under PLT): 153 Tested, 45 Partial, 9 Blocked, 204 Planned.

## Phase 1 status (verified 2026-11-30)
**Tested** (implemented, with passing automated tests): PLT-01 auth · PLT-03 organizations · PLT-04 memberships · PLT-05 roles/permissions · PLT-06 tenant context + RLS · PLT-07 app shell & org switcher · PLT-08 brands · PLT-09 job foundation · PLT-10 local storage · PLT-12 errors · PLT-13 test infra & tenant-isolation suite · PLT-14 Playwright e2e · PLT-15 audit logs · CRW-017 robots.txt checks.

**Implemented** (working, no dedicated test): PLT-11 structured logging · PLT-16 CI workflow (written; not yet executed on GitHub because the repository has no remote).

**In development:** CRW-007 blocked-crawler detection (robots.txt evidence only; log/WAF evidence comes with Phase 5).

## Phase 2 status (verified 2026-11-30)
**Tested:** VIS-001 brand mentions · VIS-002 position · VIS-003 share of voice · VIS-005 competitor mentions · VIS-008 response history · VIS-009–012 citation extraction, frequency, domains, URLs · VIS-021 competitor share of voice · VIS-ENG-ARCH adapter architecture · PRM-002 prompt creation and tracking · CMP-002–004 competitor visibility, share of voice, citations · PLT-18 usage metering · PLT-19 entitlements.

**Also tested (2026-11-30, second Phase 2 milestone):** VIS-015 historical trend chart · VIS-020 prompt-level visibility · automatic daily/weekly monitoring (part of PRM-002 tracking).

**Also tested (2026-12-01):** PRM-001 prompt discovery, first source: AI-suggested unbranded buyer questions (Gemini, model knowledge) reviewed by a person before tracking. GSC and public "People also ask" sources are still planned.

**Also tested (2026-12-01):** PGS-001 sitemap discovery · PGS-003 URL inventory (from sitemaps). **Partial:** PGS-004 page categorization (URL rules only, labelled "from URL") · PGS-016 content gaps (deterministic rules over the inventory and measured visibility).

**Blocked:** VIS-ENG-01 ChatGPT/OpenAI adapter. It is built and tested against documented response shapes, and the live call reached OpenAI, but the account has no API credits.

See [project-status.md](../project-status.md) for test evidence and next steps.
