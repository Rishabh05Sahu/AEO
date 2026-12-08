# ADR 0022 — FactCheck: brand claims, model judgements verified by code, deduplicated prioritized issues

**Status:** Accepted · 2026-12-01

## Context
Phase 6's exit criterion: "a wrong pricing claim in a captured answer creates one prioritized issue linked to evidence and sources." A false "this answer is wrong about you" alert erodes trust as much as a missed one.

## Decision
- **Claim registry** (FCT-CE01..05): a claim has a type (pricing, feature, integration, certification, performance, company, comparison, other), text, an optional source URL and a verification date. Active claims are checked; retired claims keep their findings and issues. A claim can be deleted only before any answer was checked against it. Limit: 50 active claims per brand. There is no approval workflow yet (CE07).
- **Checker (model).** Gemini (temperature 0) gets the answer as numbered segments (shared segmenter) and the numbered claims. For each statement about the brand it returns `{claimId, verdict: contradicts|supports, evidence: segment numbers}`. It never writes the statement itself.
- **Verification (code)** keeps a judgement only if all of these hold:
  - the claim and the segments exist;
  - the cited text has at least 4 words and is **about the brand**;
  - for numeric claims (pricing, performance), a contradiction states a number the claim does not contain, or, for pricing, a different kind of price (free / paid / custom); a support with numbers shares one with the claim.

  The **attribution rule**, shared with sentiment:
  - text naming the brand counts;
  - text naming only another company never counts;
  - otherwise the text belongs to the section of the nearest earlier heading-like segment (8 words or fewer) naming exactly one tracked company, so a passing "Similar to Amplitude" inside Mixpanel's section does not change the section;
  - prose without headings falls back to the last company named.
- **Issues.** One issue per (claim, normalized wording), however many answers repeat it, with an occurrence count. Severity follows a documented formula: pricing and certification are high, feature/integration/company/performance/comparison are medium, other is low, raised one level once seen in 3 or more answers.
  - A new issue alerts members (opt-out kind `factcheck.issue_opened`).
  - A **resolved** issue whose statement appears again is reopened and alerts again.
  - A **dismissed** issue stays dismissed and keeps counting.
  - Every verified judgement is stored as a finding (evidence), so claims show supported and contradicted counts.
- **When it runs.** Inside monitoring, best-effort like sentiment, for answers that mention the brand, when active claims exist. "Check recent answers" backfills the last 30 days (25 answers per run). Each check is one metered answer-engine call, with the raw response stored and reused; each answer is checked once, and failures are retried.

## Consequences
- **Live check** (Gemini 2.5 Flash) on a real list-style answer with five Mixpanel claims:
  - The model made 4 correct judgements: real-time analytics, A/B testing and a non-technical UI supported; "Free Tier Available" contradicting "no free plan, from $99/month". Salesforce was correctly not judged.
  - **The first verifier dropped all 4.** Section attribution was fooled by "Similar to Amplitude" inside Mixpanel's section, and the price rule required a number. Both rules were fixed and regression-tested; the same stored response now keeps 4 of 4.
- **The segmenter changed:** "It costs $59. Next" now splits correctly; it previously kept sentences ending in a number together to protect "### 1. Acme". Per ADR 0013 the sentiment and entity versions were bumped (sentiment-v3, entities-v3).
- **Non-numeric contradictions** (features, company facts) rely on the model's judgement plus the attribution check. The issue shows the answer's words next to the claim for a person to judge, and can be dismissed.
- **Not yet built:** suggested corrections (FCT-012), source tracing to cited pages (FCT-010), claim approval workflow and expiry (CE07–09).
