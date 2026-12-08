# ADR 0019 — Feature comparison: competitor features grouped by meaning, shown in their own words

**Status:** Accepted · 2026-12-01

## Context
CMP-G09 asks for a feature comparison across competitors. Competitors word the same capability differently ("funnels", "funnel analysis", "Compare funnels by who converts…"), so literal matching (as for integrations, ADR 0018) misses most overlaps. An AI-written comparison table would introduce claims nobody can check.

## Decision
- **Input:** the verified features of each competitor's latest successful extraction per watched features page (ADR 0018), one per competitor and normalized key.
- **Grouping:** features are embedded with `gemini-embedding-001` (cached per organization, model and key; metered as `embedding.texts`). They are grouped by the same deterministic average-linkage clustering as prompt topics (ADR 0014), with a cut-off of **0.88** calibrated for features.
- **No generated text:** a group is named after its shortest member name, verbatim (ties broken by code-point order, so names are identical on every machine). Each cell shows that competitor's own wording, with the page line on hover.
- **Display:** shared capabilities (listed by two or more competitors) form the matrix; capabilities listed by only one competitor are listed per competitor. Columns are only competitors whose features were read. "—" means "not listed on its watched pages".
- The comparison is recomputed in full on each run ("Compare features" / "Refresh comparison"). Renaming or correcting groups is not offered yet.

## Consequences
- **Live calibration** on 86 PostHog and 47 Amplitude features:
  - **0.85** merged dashboards with heatmaps;
  - **0.90** lost session replay and surveys;
  - **0.88** gave 10 shared capabilities: funnels, retention, session replay, surveys, experimentation, A/B testing, product analytics and real-time data are clearly right, while "AI prompts" with "AI automation" and "User profiles" with "user sessions" are debatable.

  Showing every competitor's own wording lets people judge each row.
- **Human corrections** (move a feature, split or rename a group) are the obvious next step and would follow the topic model (pins kept through regrouping).
- **The brand's own features** are not included yet; the brand cannot watch its own pages.
