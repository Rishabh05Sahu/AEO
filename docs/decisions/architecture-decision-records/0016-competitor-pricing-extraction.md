# ADR 0016 — Competitor pricing: the model cites page lines, code reads the prices

**Status:** Accepted · 2026-12-01

## Context
CMP-008 and the product graph's plan and price records (CMP-G03/G04) need structured plans and prices from competitor pricing pages, versioned over time (DIF-09). A wrong price in a battlecard or alert is worse than no price. Asking a model to "return the price" invites invented or remembered numbers, especially for well-known companies.

## Decision
- **Extraction:** the extractor (Gemini, structured output, temperature 0) receives the snapshot's text as numbered lines, capped at 1,500, and is told to use only that text. For each plan it returns the plan name, the line where the name appears, and 1–3 price line numbers. It never returns prices.
- **Verification is deterministic** (`verifyPlans`):
  - a plan is kept only if its name appears in the cited line;
  - its price is the first cited line that `parsePrice` can read: paid with amount, currency (USD/EUR/GBP), period (month/year/one-time) and per-unit basis, or free, custom, or not stated;
  - plans repeated in comparison tables ("Growth" / "Growth Plan") are kept once, preferring the citation with a price.
  - Each stored plan keeps its verbatim price line and the evidence line numbers.
- **Changes are deterministic** (`diffPricing`): plans are matched by name, ignoring a "plan", "tier" or "package" suffix. A price change counts only when what is stated changes (amount, currency, period or basis), so "Free" and "$0" are the same, and so are "Custom" and "Contact sales".
  - Changes are recorded only when both extractions found plans. A page that suddenly yields none is treated as a redesign, not as every plan being withdrawn.
  - Changes alert members with the opt-out kind `competitor.pricing_changed`.
- **When it runs:** pricing pages are read right after a new snapshot (first or changed) inside the page-check job, best-effort: a failure never fails the check. It is recorded as a "failed" extraction, and the UI offers "Read pricing", which queues `competitors.extract-pricing`. Each extraction is one answer-engine call against the monthly budget, and its raw response is stored and reused on retry.

## Consequences
- **Live check on three real pricing pages:**

  | Page | Lines read | Time | Tokens (in/out) | Plans | Notes |
  |---|---|---|---|---|---|
  | PostHog | 271 | 1.5 s | 4.7k / 76 | 3 | Plans with prices "not stated": PostHog prices per product by usage |
  | Amplitude | 764 | 1.8 s | 7.3k / 116 | 4 | Free; Plus "Starts at $0"; Growth and Enterprise "Custom" |
  | Mixpanel | 1,500 | 1.9 s | 15.3k / 139 | 6, later 3 | Its comparison table repeated every plan; de-duplication was added because of it |

  All plan names and price texts were on the page. Nothing was invented.
- **Usage-based prices behind calculators** are not in the HTML and are not shown. The UI says so, and shows the page's own wording ("Starts at $0") next to the parsed type.
- **Pages over 1,500 lines** are only read in part; plans in the remainder would be missed.
- **Feature, integration and positioning extraction** (CMP-009/010/012) can reuse the same "cite lines, verify by code" pattern.
