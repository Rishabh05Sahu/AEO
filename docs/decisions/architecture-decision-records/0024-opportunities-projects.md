# ADR 0024 — Opportunities from rule-based detectors; projects whose results reuse the baseline's metric definition

**Status:** Accepted · 2026-12-02

## Context
Phase 8 exit criterion (part): "opportunities convert to tasks with baselines." An opportunity feed is only useful if every item says why it exists. A result is only honest if "after" is measured exactly like "before".

## Decision
- **Detectors** (`detectors-v1`) are deterministic rules over data we already store. A model is never asked whether something is an opportunity.
  - **Week-over-week trends.** These run only with at least 10 answers in each 7-day window, and report changes of 10 points or more. Score = 40 + 2 × change in points.
    - visibility decline, with the prompts lost entirely as evidence (AGT-03);
    - competitor gain, when the competitor is at or above the brand (AGT-04);
    - share of answers citing the brand's domain halved from at least 15% (AGT-05).
  - **Last 30 days**, the same window as the content-gap view:
    - **Publisher (AGT-09):** third-party domains cited in 3 or more answers that mention a competitor but not the brand. Score = 30 + 10 per answer; top 5.
    - **Buying questions (AGT-11):** prompts with buying-intent keywords, 3 or more answers and a brand mention rate under 50%. Score = 40 + 50 × share of answers missing the brand. Intent is a keyword rule, and the reason says so.
  - **Content gaps (AGT-07/10):** reuses the Website tab's content-gap rules. High priority scores 70, medium 50.
  - **FactCheck issues (AGT-08):** open issues; high 80, medium 60, low 40.
  - **Old claims:** claims verified more than 180 days ago (score 35).
  - **Crawler blocked (AGT-12):** robots.txt blocks a search, answer or search-engine crawler. Search engine 90, search 75, user request 65. Training crawlers are excluded, because blocking them is a legitimate choice.
  - **Not built:** emerging buying topics (AGT-06) need licensed demand data.
- **Lifecycle.** Opportunities are deduplicated by (brand, type, key) and updated on every run.
  - A resolved opportunity that is detected again reopens, and an expired snooze reopens.
  - Dismissed and converted opportunities stay as they are.
  - Open or snoozed opportunities that are no longer detected are resolved, but **only** for types whose detector had enough data to decide. Too little data never counts as "fixed".
  - Detection runs daily at 06:00 UTC for brands with enabled monitoring, and on demand. New opportunities scoring 70 or more alert members (`opportunity.new`).
- **Projects** (AGT-13..19, 21..23): name, objective, owner and due date.
  - **Tasks** have an assignee (who must be a member), a due date, a status and a completion time.
  - **Comments**, and an **activity feed** that every member can read (unlike the audit log).
  - **Converting an opportunity** creates a project whose first task is the opportunity's suggestion, and starts tracking its metric.
  - Permission `project:write` belongs to members.
- **Results** (AGT-24):
  - **Tracking a metric:** brand, prompt or competitor mention rate, or the share of answers citing a domain. The baseline is measured from stored answers over the previous 14 days when tracking starts.
  - **Current value:** recomputed with the same definition and window length.
  - **Change:** shown only when both values have at least 5 answers; otherwise the UI says how many answers are needed.

## Consequences
- **Integration test** on two weeks of answers produced by the real pipeline:
  - a 100% → 0% decline, a citation loss and a publisher opportunity;
  - no buying-question opportunity, correctly, because the mention rate was exactly 50% over 30 days;
  - re-detection creates no duplicates;
  - conversion records a baseline of 0.5 from 20 answers, and a later measurement reuses that definition;
  - once the condition stopped, the citation loss resolved itself.
- **Limitations:**
  - Results are correlation over time, not causal attribution.
  - Thresholds are fixed constants, versioned with the detectors.
  - There is no calendar or kanban view.
  - Connected agents (AGT-20) come in Phase 9.
