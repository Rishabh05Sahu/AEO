# ADR 0018 — Competitor features and integrations: cited lines, literal integration matrix

**Status:** Accepted · 2026-12-01

## Context
CMP-009/010 and the product-graph records for features and integrations (CMP-G02/G05) need structured facts from competitor pages. A feature comparison across competitors (CMP-G09) is the long-term goal. ADR 0016 established the pattern: the model cites lines and code verifies.

## Decision
- **Extraction:** watched pages of type *features* or *integrations* are read after every new snapshot, best-effort inside the page check; failures are recorded and retried with "Read features". The `PageFactExtractor` (Gemini, structured output, temperature 0) receives up to 1,500 numbered lines and returns facts as `{kind, line, name}`:
  - a feature is a capability named in that line;
  - an integration is another product's name in that line.
- **Verification (code):** a fact is kept only if its name appears as whole words in its cited line. Name lengths are limited (features 3–120 characters, integrations 2–60) and each kind is capped (150 features, 400 integrations; integration directories are long). Duplicates are removed by normalized key.
- **Changes:** facts added or removed between consecutive extractions of a page, by kind and key, recorded only when both extractions found facts. Changes alert members with the opt-out kind `competitor.features_changed`.
- **Integration matrix:** deterministic, by literal normalized name across competitors. Only competitors with an extracted page are columns, and "—" is described as "not listed on the watched page", never "missing from the product".
- **Not done yet:** a feature matrix across competitors. Feature names differ in wording ("SAML single sign-on" vs "SSO"), so matching needs semantic grouping (embeddings, as in ADR 0014) with human review. It comes next.
- The "reuse stored response, else check budget, call, store, meter" logic is now one helper (`meteredModelCall`), shared by pricing and facts.

## Consequences
- **Live check:**

  | Page | Features | Integrations | Time | Tokens (in/out) |
  |---|---|---|---|---|
  | amplitude.com/integrations | 18 | 102 | 14 s | 7k / 3.7k |
  | mixpanel.com/integrations | 0 | 30 | 3 s | 2k / 0.6k |
  | posthog.com/product-analytics | 72 | 48 | 15 s | 3k / 3.9k |

  Every kept fact was on its cited line. The first cap of 120 facts per page dropped real integrations (Redshift, Reteno) and features (Error Tracking), so caps are now per kind and higher.
- **Feature quality follows the page:** marketing pages yield phrases like "jump into the matching session replay"; long sentences over 120 characters are dropped.
- **Integration pages often list SDKs and tools** (React, Python, VS Code) as integrations. They are shown as the page states them.
