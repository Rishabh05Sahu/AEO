# ADR 0020 — Battlecards: code builds the evidence, the model writes cited bullets, code verifies every bullet

**Status:** Accepted · 2026-12-01

## Context
DIF-05 asks for competitor battlecards. They are read by sales teams and repeated to buyers, so an invented price, percentage or claim does real harm. Unlike earlier features, a battlecard needs prose, which only a model can write.

## Decision
- **Evidence pack (code only).** For one competitor, code writes numbered fact sentences from stored data, each with a source link:
  - mention rates for the competitor and the brand over 30 days;
  - prompts where the competitor appears without the brand;
  - sentiment counts, descriptor phrases and negative or mixed excerpts (labelled model-estimated, ADR 0013);
  - plans with their verbatim price lines (ADR 0016);
  - integrations (ADR 0018);
  - shared and unique capabilities (ADR 0019);
  - pricing and feature changes in the last 90 days.
- **Writer (model).** Gemini (structured output, temperature 0) writes bullets for fixed sections (summary, strengths, weaknesses, pricing, recent moves, talk track). The instruction says: use only the evidence, cite ids, state no number that is not in the cited evidence, and skip sections without evidence.
- **Verification (code), per bullet:**
  - unknown citations are removed, and a bullet with none left is dropped;
  - every number in the bullet must appear in its cited evidence (normalized: "1,200" = "1200", "49.00" = "49"), otherwise it is dropped;
  - a bullet over 300 characters is dropped;
  - at most 5 bullets per section.

  Nothing is rewritten. Drop counts are stored and shown.
- **Insufficient evidence.** With fewer than 3 facts, no model call is made and the card says what to collect first.
- **Storage.** Insert-only history in `battlecards` (evidence, bullets, drop counts, engine, model, writer version); the newest card is shown. Each generation is one metered answer-engine call.

## Consequences
- **Live check** (Gemini 2.5 Flash) on a 13-item pack: 12 bullets drafted, 12 kept, every one cited, no unsupported number; 3.8 s and about 1,200 tokens.
  - The pack used real Amplitude plans, features and answer phrases, plus illustrative visibility numbers and an illustrative price change, so this verifies adherence, not real-world figures.
  - The model wrote no talk track for that pack, which is the intended behaviour when evidence does not support one.
- **Non-numeric claims are not fact-checked.** The model can still overstate (e.g. "industry leader") while citing evidence that only partly supports it. Citations make this checkable by a reader. An automated entailment check is possible later.
- **The brand's own strengths are missing** because the brand's own features and pricing are not tracked yet; talk tracks are limited to what the competitor evidence implies.
