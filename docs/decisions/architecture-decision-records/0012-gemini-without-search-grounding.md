# ADR 0012 — Gemini as a "model knowledge" engine, without Google Search grounding

**Status:** Accepted · 2026-11-30

## Context
Gemini can answer with Grounding with Google Search, which is closest to the consumer Gemini experience. The Gemini API Additional Terms of Service (effective March 23, 2026, aistudio.google.com/docs/terms, section "Grounding with Google Search") say developers will not "cache, frame, syndicate, resell, analyze, train on" Grounded Results or Search Suggestions. They also prohibit collecting Links by automated means, using Links to build an index, and "any click tracking, Link-tracking or other monitoring" of Grounded Results. Storage is allowed only for narrow cases: display optimization, end-user chat history, legal compliance.

This product's core is storing answers and analyzing mentions and citations over time, which is exactly what those terms prohibit for Grounded Results. The terms contain no equivalent restriction on ordinary (non-grounded) `generateContent` output.

## Decision
- The Gemini adapter calls `generateContent` **without** any search tool. Collection method: `api_model`, labelled "Model knowledge (no web search)". No citations are produced.
- A unit test asserts that the request contains no `tools` field, so grounding cannot be switched on by accident.
- Default model `gemini-2.5-flash` (`GEMINI_MONITOR_MODEL` overrides it).
- The dashboard compares engines with their collection method shown. Model-knowledge and search-grounded rows are not presented as like-for-like.

## Consequences
- Gemini results show what the model recommends from its training data. They complement, not replace, search-grounded engines.
- Revisit if Google offers terms that permit monitoring use of grounded results, or through a licensed data provider.
- **Privacy:** on Google's unpaid tier, Google may use prompts and responses to improve its products, and human reviewers may read them. A paid (billing-enabled) Google project is required before customer data is processed in production.
