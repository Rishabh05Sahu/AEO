# ADR 0031 — Shopping visibility: catalog products in collected answers, price accuracy, listing health

**Status:** Accepted · 2026-12-04

## Context
Phase 13 asks whether a store's products show up in AI answers, whether they're linked, and whether the price an assistant states is right. It also asks what in a listing gets in the way (SHP), within the exit "imported catalog monitored in at least one engine that legitimately exposes product results".

ChatGPT Shopping and Google Shopping placements have no official API, so they're out of scope. Scraping them would break the provider-adapter rules (ADR 0009).

What engines do expose legitimately is their web-search APIs: OpenAI Responses with web search and Gemini with Google Search grounding. The platform already runs the brand's prompts on both, with citations.

## Decision
- **Source.** Product visibility is measured on the answers already collected for the brand's tracked prompts, on every configured engine and schedule. "Shopping prompts" are ordinary prompts built from chosen products with fixed, visible templates: where to buy, reviews, alternatives. No model writes them.
- **Matching (rules `products-v1`, deterministic, no model call).** Done after each answer is recorded, best effort like sentiment and fact-checking.
  - **By title:** the full product title appears as a phrase, ignoring case, accents, punctuation and a leading "The". Titles of three or more words count alone. Two-word titles ("Gift Card") count only when the answer names the brand; unit tests caught "a gift card" being taken for the product. One-word or very short titles count only by URL.
  - **By URL:** the answer cites or contains the product's own page (same host, `/products/<handle>`).
  - **Placement:** position among the brand's products in the answer.
- **Price accuracy.** Prices are read from the sentence naming the product (symbols and ISO codes; "$" means the catalog's dollar currency) and compared with the variant price range, with 1% or 0.50 tolerance.
  - Outcomes: match, mismatch, not stated, or unverifiable (other currency, or no catalog price).
  - Mismatches are listed with the sentence and a link to the answer.
- **Listing health (rules `catalog-health-v1`).** Checks: a stated price that differs, not on the online store (no link possible), no price, no or thin description (under 120 characters), one- or two-word title, title over 150 characters. Each comes with its fix. Products not for sale are skipped.
- **Context (rules `products-v2`, amended 2026-12-04 after the first live run).** Gemini's answers to "Where can I buy the Collection Snowboard: Hydrogen from Snitch?" only repeated the name: "I cannot confirm if the Collection Snowboard: Hydrogen … is available". v1 counted that as the product appearing. v2 records two flags:
  - **prompted:** the question named the product;
  - **unrecognized:** the sentence says it cannot find, confirm or does not know the product. Or, when asked by name, the answer carries such a disclaimer anywhere and states no price or link.

  Only unprompted, recognised mentions count as appearances. Questions about a product show "known when asked" separately. A cited product page always counts as recognised.
- **Re-scans.** `shopping.rescan` re-matches the last 90 days of answers. It's queued after each catalog sync, best effort, and runs on "Rescan answers".
- **Storage.** `product_mentions` holds one row per answer and product, with the rules version. It is tenant RLS-scoped, and deleted with the answer or the product.

## Consequences
- **Monitored on real data:** the catalog of a real Shopify development store (17 products) is monitored on real Gemini answers. Its products aren't mentioned, as expected for sample products in a password-protected store. Mentions, links and price checks are integration-tested through the real prompt-run path.
- **Not measured:**
  - ChatGPT and Google Shopping placements;
  - marketplace listings (Amazon waits for a terms-of-service review);
  - product structured data on the store's pages, since the page inventory doesn't record structured data yet.
- **Possible false flag:** "Not on the online store" relies on Shopify's `onlineStoreUrl`. That may be empty for a password-protected development store even when the product is on the sales channel, so it's to be confirmed on a live store.
- **Not built:** listing rewrites (AI-drafted descriptions) and SKU-level variant tracking. Content Studio can already draft a product page from a brief.
