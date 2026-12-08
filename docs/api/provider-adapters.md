# Answer-Engine Provider Adapters

Related: [ADR 0009](../decisions/architecture-decision-records/0009-answer-engine-adapters.md), [integration-architecture.md](../architecture/integration-architecture.md). Planned package: `packages/answer-engines` (created in Phase 2).

## 1. Interface

```ts
type CollectionMethod =
  | "api_model" | "api_search_grounded" | "licensed_panel"
  | "customer_supplied" | "browser_capture" | "fixture";

interface EngineCapabilities {
  engine: EngineId;                     // "openai" | "perplexity" | "gemini" | ...
  collectionMethods: CollectionMethod[];
  models: string[];
  supportsCitations: boolean;           // the provider returns structured sources
  supportsWebSearch: boolean;
  supportsLocale: boolean;              // can request country/language
  supportsLocation: boolean;            // finer geo (city / coordinates)
  maxPromptChars: number;
  rateLimit: { requestsPerMinute: number };
  live: boolean;                        // false until verified against a real account
}

interface PromptRunInput {
  promptText: string;
  model: string;
  collectionMethod: CollectionMethod;
  locale?: string;                      // BCP-47
  country?: string;                     // ISO-3166
  persona?: { systemContext: string };  // persona framing, recorded with the run
  signal: AbortSignal;
}

interface RawAnswer {
  engine: EngineId;
  model: string;
  collectionMethod: CollectionMethod;
  requestedAt: Date;
  completedAt: Date;
  payload: unknown;                     // exact provider response, stored to object storage
  usage?: { inputTokens?: number; outputTokens?: number; costUsd?: number };
}

interface NormalizedAnswer {
  text: string;                         // answer text as returned
  citations: { url: string; title?: string; position: number; providerData?: unknown }[];
  searchQueries?: string[];             // fanout queries, if the provider exposes them
  providerData?: unknown;               // provider-specific, not cross-provider comparable
}

interface AnswerEngineAdapter {
  getCapabilities(): Promise<EngineCapabilities>;
  runPrompt(input: PromptRunInput): Promise<RawAnswer>;
  normalizeAnswer(raw: RawAnswer): Promise<NormalizedAnswer>;
  healthCheck(): Promise<ProviderHealth>;
}
```

Brand/competitor mention detection, position ranking and sentiment are **not** adapter responsibilities. They run in the analysis pipeline over `NormalizedAnswer`, so every engine is scored the same way.

## 2. Capability matrix (planning)

> **Every row is unverified.** Before implementing an adapter, confirm models, endpoints, citation/search fields, locale controls, rate limits and terms of service against the provider's current official documentation, and record the source and date in the adapter's README.

| Engine | Likely methods | Citations exposed via API | Notes |
| --- | --- | --- | --- |
| OpenAI (ChatGPT) | `api_model`, `api_search_grounded` | With the web search tool — verify | The API is not the ChatGPT consumer product; label it accordingly |
| Perplexity | `api_search_grounded` | Yes (search results) — verify | Sonar API family |
| Google Gemini | `api_model`, `api_search_grounded` | With Google Search grounding metadata — verify | Grounding terms may restrict display or storage |
| Anthropic Claude | `api_model`, `api_search_grounded` | With the web search tool — verify | |
| Google AI Overviews / AI Mode | `licensed_panel` (SERP data providers), `customer_supplied` | Via provider | No direct official API assumed. No scraping that violates Google's terms |
| Microsoft Copilot | `licensed_panel`, `customer_supplied` | Via provider | Consumer Copilot has no general answer API assumed |
| DeepSeek | `api_model` | Unlikely — verify | Data residency review needed |
| xAI Grok | `api_model`, `api_search_grounded` (if offered) | Verify | |
| Fixture | `fixture` | Fixture-defined | Tests and labelled demo only |

`browser_capture` is listed for no engine until a legal and terms review approves it for that specific engine. CAPTCHA solving, rotating identities to evade limits, and other access-control circumvention are prohibited.

## 3. Normalization rules

1. **Preserve the raw payload** byte-for-byte in object storage before parsing. `answer_snapshots.raw_ref` points to it.
2. Validate the provider response with a Zod schema. If it fails, store the raw payload, mark the snapshot `normalization_failed` and alert. Never guess.
3. Normalize URLs: lowercase the host, strip tracking parameters (`utm_*`, `gclid`, …) and fragments; keep the original URL as well. Derive the registrable domain using the Public Suffix List.
4. Citation `position` is the order in which the provider lists sources (1-based). Inline citation markers are mapped to sources when the provider supplies the mapping.
5. Do not fabricate missing fields. Absent means `null`, not inferred.
6. Record `normalizer_version`, so outputs can be recomputed from raw payloads.
7. Each snapshot carries engine, model, method, locale/country, persona id, `captured_at` and usage/cost.

## 4. Fixtures policy

- Fixtures live next to the adapter (`__fixtures__/<engine>/<case>.json`). They are derived from documented response examples or from sanitized real responses (no customer data, no keys).
- The `fixture` adapter exists for tests and **clearly labelled DEMO organizations**. Its snapshots have `collection_method = 'fixture'`, which the UI badges as "Demo data". It can never run in an org that is not flagged as demo.
- Metric calculations are unit-tested against fixtures with known expected outputs.
- An adapter marked `live: false` cannot be selected for scheduled monitoring in production.
