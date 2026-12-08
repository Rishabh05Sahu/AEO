# ADR 0014 — Prompt topics: cached embeddings, deterministic average-linkage grouping, human edits win

**Status:** Accepted · 2026-12-01

## Context
PRM-008 asks for topic clusters. They must be reproducible for the same embedding model and parameters, and people must be able to rename, merge and split clusters, with those edits surviving re-clustering. A brand tracks at most 25 active prompts by default (paused prompts are kept), so the input is small.

## Decision
- **Embeddings:** Gemini `gemini-embedding-001`, task type `CLUSTERING`, 768 dimensions, verified live. The `TextEmbedder` contract in `@acknowleg/answer-engines` has a fixture (word-hash) implementation for tests. Vectors are cached in `prompt_embeddings` with model and text hash, so a prompt is embedded again only when its text or the model changes. Embedded texts are metered as `embedding.texts`. They are separate from answer-engine calls and have no limit yet.
- **No pgvector:** vectors are stored as `double precision[]` and grouped in memory. At hundreds of prompts per brand an extension adds operational cost with no benefit. Revisit for document search (FactCheck), where pgvector is the plan.
- **Grouping:** average-linkage agglomerative clustering on cosine similarity with a fixed cut-off, `SIMILARITY_THRESHOLD = 0.87`. Input is sorted by id and ties are broken by position, so the same vectors always give the same groups; there is no random seed. Groups of one stay "not in a topic". Each run stores the engine, model, dimensions and cut-off in its job output.
- **Calibration:** run live on 12 realistic B2B analytics prompts.

  | Cut-off | Result |
  |---|---|
  | 0.85 and 0.87 | Identical groups: tools and comparisons (5 prompts), retention and churn (2), funnels (2), 3 prompts on their own |
  | 0.89 | Only one group survived; the other 7 prompts ended up alone |

  Similarities from this model sit high (0.75–0.95 for unrelated product questions), so the cut-off is model-specific. A different embedding model needs a new calibration.
- **Human edits win:**
  - Renaming sets `name_source = user`, and the name is kept.
  - Moving a prompt to a topic, a new topic, or "no topic" pins it, and regrouping never moves pinned prompts. "Automatic" unpins it.
  - Topics holding pinned prompts act as anchors: an unpinned prompt joins one when its average similarity to the pinned members reaches the cut-off.
  - New groups take over an existing topic's id (and its human name) when they share at least half their members (Jaccard ≥ 0.5).
  - Merging moves all prompts into the target, pinned.
  - Empty topics are removed.
- **Names:** automatic names list up to three words shared by at least half the prompts (at least two of them), shown as written in the first prompt that uses them, with company names excluded. Prompts are processed in creation order, so names are deterministic.

## Consequences
- Topics are reproducible, explainable and cheap. The prompt-level dashboard gains a "Visibility by topic" roll-up.
- **Name fallback:** when the prompts in a group share no words (for example "retention" vs "churn"), the name falls back to one of the prompts. Every name is labelled "Auto-named" and can be renamed. LLM-written names would read better, but they would be model output and would need the same evidence discipline as sentiment.
- **Average linkage is conservative:** loosely related prompts, such as "improve retention in B2B SaaS", may stay ungrouped. People can move them, and the move is kept.
- **Concurrent edits:** grouping reads and writes inside one tenant transaction after embedding, so a pin made while it runs is never overwritten by stale data. A prompt added during a run is grouped on the next run.
