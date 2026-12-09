# ADR 0046 — Claude and Perplexity as monitored answer engines

**Status:** Accepted · 2026-12-09

## Context
Visibility was measured on two engines: OpenAI (search-grounded, ADR 0009) and Gemini without grounding (ADR 0012). Buyers also ask Claude and Perplexity, and competitors report them. An engine must only appear when we can actually reach it (no simulated engines).

## Decision
- **Claude** (`anthropic`): Messages API through the official `@anthropic-ai/sdk`, model `claude-opus-5-5` by default (`CLAUDE_MONITOR_MODEL` overrides), with the server-side web search tool `web_search_20260209` (at most 5 searches, approximate user location from the prompt's country). Collection method `api_search_grounded`.
  - A paused server-side search turn (`pause_turn`) is resumed up to 3 times by resending the assistant turn; no extra user message.
  - Server-side refusal fallbacks are on (`server-side-fallback-2026-07-01`, `fallbacks: "default"`): a declined request is answered by the fallback model, and the stored model is the one that served the answer (`response.model`). A final `refusal` fails the run without retry.
  - Inline citations are the `web_search_result_location` citations on text blocks; other search results are stored as consulted sources. Search queries come from `server_tool_use` inputs.
- **Perplexity** (`perplexity`): Sonar chat completions over HTTPS (no official TypeScript SDK), model `sonar` by default (`PERPLEXITY_MONITOR_MODEL` overrides), with the prompt's country as user location. Numbered citations referred to in the text as [n] are inline; the rest and other search results are consulted sources.
- Both follow the adapter contract: the raw payload is stored before normalizing; auth and billing errors are never retried; rate limits and server errors are.

## Consequences
- An engine turns on as soon as its key is set (`ANTHROPIC_API_KEY`, `PERPLEXITY_API_KEY`); each answer counts against the monthly call budget like the others.
- Each monitored prompt costs one call per engine; Claude with web search is billed per token plus per search.
- Answers approximate, but are not identical to, the consumer apps; the provenance note says so.
- Before processing customer data, confirm each provider's commercial terms allow storing and analysing the answers (as was done for Gemini in ADR 0012).
