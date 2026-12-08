# ADR 0023 — Content Studio: evidence-grounded drafts, versioned review, idempotent WordPress publishing

**Status:** Accepted · 2026-12-02

## Context
Phase 7 exit criterion: "brief → draft → approval → publish to a real CMS test site with idempotent publishing and recorded result." Generated marketing copy is where invented numbers do the most damage, and publishing to a customer's site is the platform's first write to an external system.

## Decision
- **Brief** (CNT-07): type (article, FAQ, comparison, landing), title, audience, target prompts from the brand's prompt library, extra questions, an optional outline, and the competitor for comparisons.
- **Draft** (CNT-12..17, metered job):
  - The writer (Gemini structured output) receives the brief and an **evidence pack**: the brand's active FactCheck claims (C1…), plus, for comparisons, the battlecard evidence pack (E1…: measured visibility, verified plans, features, changes).
  - It returns typed blocks (h2, h3, p, li) that cite evidence ids, and a meta description. Code renders the blocks to Markdown. The pack is stored on the document.
- **Fact flags** (CNT-33): every version, generated or edited, is checked by code. A sentence whose numbers appear in no evidence text is flagged for a person to check. Numbers inside names (B2B, GPT4) are not numbers.
- **Score** (CNT-23..32, `content-score-v1`): weighted, rule-based checks, each with what it measured:
  - opens with a direct answer;
  - structure (H2 sections, or question headings for FAQs);
  - FAQ section;
  - coverage of the target questions;
  - length per type;
  - meta description;
  - links to the brand's domain;
  - no flagged numbers.

  The score is not a ranking prediction.
- **Editor** (CNT-34 v1): Markdown (a documented subset) in a textarea with a server-rendered preview. The renderer escapes all source HTML and emits only fixed tags and http(s) links, so the preview and the published HTML carry no injected markup. Tiptap and real-time editing are deferred (CNT-39 is Phase 10).
- **Versions** (CNT-36): immutable. Save creates the next version; restore copies an old one into a new version.
- **Review** (CNT-40/45):
  - A writer requests review of the latest version. Approvers (`content:approve`: admin, owner) approve or request changes, with a comment.
  - Nobody approves their own request except an owner, and that is audited as `selfApproval`.
  - Editing reopens the document: it returns to draft and pending reviews are cancelled.
  - Only the approved version can be published.
- **Permissions:**
  - `content:write` for members;
  - `content:approve`, `content:publish` and `integration:manage` for admins and owners.
- **CMS connection** (CNT-42):
  - **Credentials:** a WordPress site URL, a username and an application password. The password is encrypted with AES-256-GCM (`SECRETS_ENCRYPTION_KEY`) and bound to the organization as associated data. It is never returned or logged; audit entries record only the site and the username.
  - **Verification:** a worker job signs in (`users/me`, requires `publish_posts`).
  - **Disconnect:** deletes the secret, but keeps the row so publication history stays.
- **Publishing** (CNT-43/44/46/47, worker job, SSRF-guarded transport):
  - **Modes:** WordPress draft, published, or scheduled. Scheduled posts use WordPress's own `future` status at a UTC instant chosen in the browser's time zone.
  - **Idempotency:** one remote post per (document, site).
    - A document that already has a post on the site gets it updated. If that post was deleted there, a new one is created.
    - A retry after a lost response finds the post it already created: same title, modified since the publication started (with a 5-minute clock-skew margin). It updates that post instead of creating a duplicate.
    - Every publication records the post id, URL, remote status, created or updated, and any error. A final failure alerts members.
  - **Rollback:** republish any version that was published before.
  - **Transport:** uses `?rest_route=`, so sites without pretty permalinks work.
  - **Local test site:** private origins such as the local WordPress (`pnpm cms:up`) are reachable only through `CMS_DEV_ALLOWED_ORIGINS`, which is ignored in production.

## Consequences
- **Live checks:**
  - **WordPress 6.8 in Docker:** through the real transport, every step worked. Sign-in, create a draft, update the same post to published, schedule with the correct UTC date, and find the post by title after a simulated crash. The stored HTML matches exactly, a deleted post returns 404 and a bad password returns a clear error. A private origin not on the allowlist is still blocked.
  - **Gemini 2.5 Flash** drafted an FAQ from five claims with no invented facts or citation ids. Two flaws it exposed in our code were fixed:
    - "B2B" was read as a number;
    - FAQ pages were scored on H2 sections.
- **Limits:**
  - Only WordPress is supported; Webflow, Shopify and Contentful come later.
  - There is no featured image, categories or SEO-plugin meta: the meta description goes to the WordPress excerpt.
  - Title-based recovery could adopt a post with the same title that someone edited on the site during the retry window. This is unlikely, and it is documented.
- **Not built yet:**
  - research workspace (CNT-01..06);
  - calendar (CNT-08/09);
  - prioritization (CNT-10);
  - refresh recommendations (CNT-11);
  - comments and mentions (CNT-37/38);
  - sharing (CNT-41);
  - experiments (DIF-07);
  - skills (COL-10/12/16).
