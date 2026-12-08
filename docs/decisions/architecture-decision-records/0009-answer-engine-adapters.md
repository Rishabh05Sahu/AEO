# ADR 0009 — Answer-engine provider adapters with explicit collection method

**Status:** Accepted · 2026-11-29

## Decision
Each answer engine (ChatGPT, Perplexity, Gemini, Claude, Google AI Overviews / AI Mode, Copilot, DeepSeek, Grok, …) is an adapter declaring its **capabilities** and **collection method**:

| Method | Meaning |
| --- | --- |
| `api_model` | Model API response. Not the consumer product's answer. |
| `api_search_grounded` | Model API with web search / grounding enabled. |
| `licensed_panel` | Third-party licensed data with contractual rights. |
| `customer_supplied` | Uploaded or connected by the customer. |
| `browser_capture` | Consumer UI capture, only where the provider's terms permit. Never CAPTCHA bypass or access-control circumvention. |
| `fixture` | Tests and labelled demo data only. |

Every answer snapshot stores collection method, provider, model, locale and a raw-payload reference. Dashboards label and filter by method. API results are never presented as consumer-facing answers.
Raw responses go to object storage; normalized mentions and citations go to Postgres.
