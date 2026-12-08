# ADR 0017 — Competitor discovery from stored answers: measured counts, verified names, estimated "competes"

**Status:** Accepted · 2026-12-01

## Context
CMP-001 asks to discover competitors. The most relevant signal is which companies AI answers to the brand's own prompts actually name. Literal mention detection only finds tracked companies, so untracked ones need extraction.

## Decision
- **Extraction:** an `EntityExtractor` (Gemini, structured output, temperature 0) reads one stored answer, split into numbered segments (shared with sentiment, ADR 0013). For each software company or product it returns the name as written, 1–3 cited segments, and `competes`: whether the answer presents it as an alternative for what the brand sells. The brand's description serves as the category, falling back to "the same need as" the tracked companies. Tracked names are listed so the model skips them.
- **Verification (code):** a name is kept only if it appears as whole words in a cited segment. It is dropped if it is the brand or a tracked competitor, by name, alias or domain label, also inside a longer name ("Amplitude Analytics"). Names are grouped by a normalized key (case, punctuation, legal suffixes and parenthesized text removed).
- **Ranking:** candidates are ranked by **measured** distinct answers naming them in the last 30 days. "Likely competitor" is shown when at least half of those answers mark the company as competing, and it is labelled as an AI estimate.
- **Decisions:** "Track" creates the competitor through the normal service (same limits and audit). "Dismiss" hides the key for good.
- **Cost:** scanning is manual ("Scan N answers", 25 per run). Each answer is scanned once, at one answer-engine call against the monthly budget, with the raw response stored and reused. Failed scans are recorded and retried on the next run.

## Consequences
- **Live check** on three real Gemini answers about analytics tools: 9–17 companies kept per answer, all verbatim, and the tracked PostHog excluded.
  - Without the competes judgement, most results were complementary tools (Excel, Google Sheets, WordPress, ad managers). With it and a product-analytics category, only Heap was a likely competitor and the rest went to "other tools".
  - About 1.7–3.9 s and 2k input tokens per answer.
- Name variants that differ in more than formatting ("Looker Studio" vs "Google Data Studio") count separately.
- "Competes" is a model judgement on one answer; the vote across answers smooths it, but people make the final decision.
- Scanning is not automatic, to keep monitoring costs predictable. A scheduled scan can follow once budgets per feature exist.
