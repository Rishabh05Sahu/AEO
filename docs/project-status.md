# Project Status

_Last updated: 2026-12-09 · Current phase: **Phase 16: sales and conversion. Live at https://aeo.statwide.com (AWS Mumbai single server, Postgres on the same server since 2026-12-10, ADR 0047). Email via Resend waits on DNS records for statwide.com**_

This file lets a new session continue without repeating analysis. Read it first, then [CONTRIBUTING.md](../CONTRIBUTING.md).

## 1. Where we are

| Phase | State |
| --- | --- |
| 0 — Inspection & planning | Done. PRD (417 feature rows), architecture, database, security and operations docs, ADRs 0001–0011. |
| 1 — Foundation | Done and verified. |
| 2 — First visibility vertical slice | **Built and verified end to end with the fixture engine.** Live OpenAI collection is blocked: the OpenAI account returns `credit_balance_exhausted`. |

### Phase 2 delivered
- **Competitors** (name, domain, aliases; per-brand limit) and **prompts** (text, country, pause/resume; active-prompt limit). Deletion is refused when answer history exists.
- **Brand aliases** for mention detection.
- **`@statwide/answer-engines`:** adapter contract with explicit collection method and capabilities, plus error classification (quota/auth are never retried).
  - **OpenAI adapter:** Responses API with `web_search`, user location and `web_search_call.action.sources`; `store: false`.
  - **Fixture adapter:** synthetic, labelled.
  - **Registry:** an engine without credentials is absent, never simulated.
- **Job `visibility.run-prompt`.**
  - Before calling the engine: checks the monthly call budget.
  - After the call: stores the raw response (`orgs/<org>/answers/<run>.json`) and meters usage immediately.
  - Records the evidence: extracts mentions (literal, word-boundary, overlap-safe) and classifies citations (brand / competitor / other, inline vs consulted).
  - Writes snapshot, mentions and citations atomically.
  - A retry reuses the stored answer, so the provider is never paid twice.
- **Metrics** (pure, unit-tested): mention rate, share of voice, average position, top cited domains, daily brand series.
- **UI:**
  - Brand tabs: Visibility / Prompts / Competitors / Settings.
  - Visibility dashboard: setup checklist, Run monitoring, metric cards, you vs competitors, cited sources, recent runs.
  - Answer evidence page: full text, provenance badges, mentions, sources.
  - Sidebar: "AI Visibility"; Settings: Usage page.
- **Data:** migration `20261130135835_visibility`: 8 tables, all with RLS. `usage_events` is append-only and `entitlements` read-only for the app.

### Phase 2, milestone 2 (2026-11-30)
- **Automatic monitoring:** per-brand schedule (off / daily / weekly) on the Visibility tab, showing the next run and the last result.
  - A workers cron job (`visibility.dispatch-schedules`, every 10 minutes, UTC) finds due schedules through the read-only scheduler context.
  - Each schedule is claimed atomically (no double runs across workers), then runs are queued through the same code path as "Run monitoring now" (budget check, audit with `source: schedule`).
  - Skipped brands record the reason and still advance.
- **Trend chart** (daily brand mention rate; hover tooltips; screen-reader table) and a **visibility-by-prompt** table (weakest prompts first, leading competitor).
- `JobQueue.runSystemJob` for cron jobs that belong to no tenant. Exported domain service functions are all `async`, so errors always surface as promise rejections.
- **Test infrastructure fix:** see milestone 3.

### Phase 2, milestone 3: team invitations (2026-11-30)
- **Team page:** admins create an invitation (email + role) and get a one-time link to share (no email provider yet). Pending invitations are listed and can be revoked; re-inviting an email invalidates the previous link. Only owners invite or revoke owners.
- **Link security:** 32 random bytes; only the SHA-256 hash is stored. Links expire after 7 days and work once (conditional claim). The signed-in email must match the invitation.
- **Invite page** `/invite/[token]`: preview, sign-up/sign-in with a validated `next=` return (open-redirect safe), accept → organization home.
- **RLS:** a new invite-token context can read exactly one invitation row. Migration `invitations`; no DELETE grant.
- **E2E now runs against a production build** (`next build` + `next start` on port 3101). Root cause of the earlier flaky runs: dev-mode hot reload reacting to file writes (first Playwright artifacts, then Next's own dev log). The suite went from ~2 minutes and intermittent failures to 1.4 minutes and stable.

### Phase 2, milestone 4: Gemini engine and engine comparison (2026-11-30)
- **Gemini adapter** (`gemini-2.5-flash` by default). It runs **without Google Search grounding**: Google's terms forbid storing and analyzing Grounded Results, which is this product's core use (ADR 0012). It is labelled "Model knowledge (no web search)" and produces no citations.
- Error classification verified on real Google error bodies (an invalid key arrives as 400 `API_KEY_INVALID`).
- Real `generateContent` response kept as a test fixture.
- **Engine comparison** (VIS-017): a "By answer engine" table on the dashboard, with the collection method on every row. Shared collection-method labels.
- **First live end-to-end run with a real engine.** Mixpanel vs Amplitude/PostHog, prompt "best product analytics tools for B2B SaaS startups": `gemini-2.5-flash` answered (10,172 chars), and mentions were detected in order Amplitude #1, Mixpanel #2, PostHog #3 (6 occurrences each). Usage was metered and the evidence page labelled the result correctly.

### Phase 2, milestone 5: answer change detection (2026-11-30)
- After each answer, the worker compares it with the previous answer to the same prompt from the same engine, in the same transaction, and records **structured** changes in `answer_changes`: brand lost/gained, position moved, competitors added/removed, sources added/removed. Wording is ignored, since answers are always phrased differently.
- Dashboard "What changed" feed in plain language with links to both answers; the evidence page shows "Compared with the previous answer".
- Migration `answer_changes` with enum `answer_change_kind`; RLS; insert-only for the app.
- **Live check:** two real Gemini answers to the same prompt (10,172 vs 10,767 chars) had the same structure (Amplitude #1, Mixpanel #2, PostHog #3), and correctly produced **no** change, so there is no noise from rewording.

### Phase 2, milestone 6: visibility alerts and in-app notifications (2026-11-30)
- Alerts (VIS-022) fire for **brand lost**, **brand gained** and **position decline**. Neutral churn (competitors, sources) stays in the change feed only, to avoid alert fatigue.
- Every member of the organization is notified, in the same transaction as the answer and its change record. Each person gets at most one notification per change (unique `user_id, source_id`).
- Notification text is shared with the dashboard (`describeChange` moved into the domain).
- `notifications` table with **recipient-level RLS**: reads and updates require `user_id = app.user_id` (new `withTenantUser`); the worker only inserts.
- UI: header bell with unread count, Overview → Notifications page, Open (marks read, then goes to the evidence) and Mark all as read.
- **Test infrastructure finding:** stopping a background worker left the real node process running (`npx` wrapper killed, `tsx` child kept). Four stale workers, some with old code or no Google key, were consuming jobs. All were killed and the full e2e suite was re-run with exactly one fresh worker: 8/8 passed. Rule: stop workers by command line and verify none remain.

### Phase 2, milestone 7: alert preferences (2026-11-30)
- Each member chooses, per organization, which alert kinds they receive and which brands are muted (Settings → Alert preferences; also linked from Notifications).
- Opt-out storage (`disabled_kinds`, `muted_brand_ids`): new alert kinds and new brands are on by default, so nobody silently misses alerts.
- The worker filters recipients with the pure `shouldNotify` rule.
- `notification_preferences` RLS: the tenant may read (the worker needs everyone's choices; no customer data); insert and update only for the member's own row. Muted brands must belong to the organization.

### Phase 2, milestone 8: prompt discovery (2026-12-01)
- **Suggested prompts** card on the Prompts tab (PRM-001, first source). The user describes what they sell and picks a market. A worker job (`prompts.discover`) asks Gemini for up to 10 unbranded buyer questions with an intent (category / problem / use case / comparison / alternatives) and a one-line rationale. Each suggestion is then added or dismissed.
- **Honest labelling:** every suggestion shows "AI-suggested · <model>"; the card states that suggestions are not search-volume or demand data, and the instruction tells the model not to claim frequency.
- **Filtering before review:** suggestions naming the brand (would inflate visibility; same literal matcher as mention detection), duplicates of tracked prompts or of earlier suggestions (case, spacing and trailing punctuation ignored), and invalid lengths are dropped and counted in "Last run".
- **Cost control:** checked against the monthly answer-engine budget, metered as one call, raw response stored and reused on retry, one run per brand per minute. Live cost: about 240 input + 400 output tokens per run (`thinkingBudget: 0`).
- **Accepting** runs inside one transaction: same active-prompt limit, duplicate check and audit as adding manually, then a conditional status update (two reviewers cannot both decide).
- **Live check:** Gemini produced 10 relevant suggestions covering all five intents, none naming the brand. The first run showed Gemini naming products (Heap, Pendo) when no competitors were listed. The instruction now forbids that case explicitly, and a re-run contained no product names.

### Phase 2, milestone 9: website page inventory (2026-12-01)
- **Website** brand tab. "Build inventory" queues `website.page-inventory`. The worker reads robots.txt `Sitemap:` lines (falling back to `/sitemap.xml`), follows sitemap indexes on the same site, reads gzip sitemaps and stores each raw file. Only sitemap files are fetched, never the pages, all through the SSRF-safe fetcher.
- **Limits:** 25 files and 5,000 pages per run, 10 MB per file. Truncation, off-site URLs and failed files are reported on the card.
- **Page types from URL rules** (15 types; real language prefixes such as `/en-us/` are ignored). They are labelled "Type (from URL)", and page content is never read. Counts per type act as filters.
- **History:** pages are upserted in bulk, with `last_seen_run_id` marking what the latest successful run listed. New pages since the previous run are counted. Removed pages are kept but no longer shown as current.
- **Failure behaviour:** if no sitemap is readable, the run fails with the URLs it tried, and the previous inventory stays visible (a temporary 404 never looks like an empty site).
- The AI crawler access card moved from Settings to the Website tab.
- **Live check:**
  - mixpanel.com: 1,541 pages from 11 files in 4.4 s.
  - anthropic.com: 601 pages in 0.8 s.
  - posthog.com: lists 12,016 URLs; correctly truncated at 5,000.
  - The live check found two classifier bugs, both fixed with tests: `/ai` was read as a language prefix, and `/research` and `/engineering` were not counted as articles.

### Phase 2, milestone 10: content gaps (2026-12-01)
- **Content gaps** card on the Website tab (PGS-016, first cut). Pure, deterministic rules computed on read; no migration:
  1. **Competitor without a comparison or alternatives page.** A competitor counts as covered when a comparison or alternatives page, or any `vs` URL, contains its name, alias or domain label as whole words. Ranked high when the competitor is mentioned in more answers than the brand, with both rates shown.
  2. **Missing core page types:** pricing, customer stories, integrations. A type counts as present if a page has that type or any URL contains its word.
  3. **Weak prompts without a matching page:** brand mention rate under 50% and no URL sharing two of the prompt's distinctive keywords (stopwords and company names removed). High priority when the brand is never mentioned.
- Without answers, gaps are not ranked by visibility and prompt rules are skipped; the card says so. Viewers can read gaps.
- **Live check** on the real Mixpanel test brand (Amplitude and PostHog as competitors, 2 real Gemini answers):
  - Correctly found comparison pages for both competitors (e.g. `/compare/amplitude/`) and no prompt gap.
  - Exposed one false positive, "No integration pages": Mixpanel lists its integrations under `docs.mixpanel.com/…/integrations/…`. Fixed by the key-word rule; a re-run reports no gaps.

### Phase 2, milestone 11: scheduled inventory refresh (2026-12-01)
- **Automatic refresh** (off / daily / weekly) on the Website tab's page inventory, with next and last run shown.
- Worker cron `website.dispatch-inventories` (every 10 minutes, UTC), built like the monitoring dispatcher: reads due rows through the read-only scheduler context, claims each one atomically in its own tenant, queues `website.page-inventory` with an idempotency key, and writes an audit row with no user (`source: schedule`).
- Turning it on runs the first refresh immediately only when the brand has no inventory yet; otherwise it waits one interval.
- Migration `inventory_schedules` (RLS tenant policy plus scheduler-context SELECT; no DELETE grant).
- The schedule selector is now a shared component used by monitoring and inventory.

### Phase 3 start, milestone 12: sentiment and how AI describes the brand (2026-12-01)
- **VIS-006 sentiment**, model-estimated (ADR 0013). For every answer that mentions a tracked company, the model labels each company positive / neutral / negative / mixed. It must cite 1–3 numbered segments of the answer as evidence, so the quote is always the answer's own text. It can also name up to 5 descriptor phrases.
- **Verification** drops a label whose cited text is under 5 words, or is not about that company (it must name the company or sit in its section of a list). It also drops descriptors that are single words or not found in the answer.
- **Runs inside monitoring, best-effort:** a failure, a missing model or an exhausted budget never fails the run. **Backfill:** "Analyze N earlier answers" queues `visibility.analyze-sentiment` (25 answers per run). Each analysis is metered against the monthly answer-engine budget, and its raw response is stored and reused on retry.
- **UI:** a "How AI describes {brand}" card on the dashboard shows label counts per company, the phrases used about the brand and its newest negative or mixed portrayals with links to the answers. The evidence page has a Sentiment card with the cited text and descriptors. Everything is labelled with engine, model and classifier version.
- Migration `answer_sentiments` (RLS; SELECT/INSERT only).
- **Live check** (`gemini-2.5-flash`, two real answers): the first design, exact quotes, failed on a list-style answer. The model gave a bare name, then labels, then rewritten bullets; verification stopped all of it. Citing segment numbers fixed this: 8 of 8 companies kept with real evidence, about 2.2 s and 2,100 tokens per answer.
- **Fixed on the way:**
  - The dashboard could stop auto-refreshing while a run still showed "running": the overview and the runs list are separate reads, and a run could finish between them.
  - The inventory e2e test left a weekly refresh enabled in the shared database; the test now turns it off, and the one leftover test schedule was disabled.

### Phase 3, milestone 13: prompt topics (2026-12-01)
- **PRM-008 topic clusters** (ADR 0014). "Group prompts into topics" on the Prompts tab queues `prompts.cluster-topics`. Each prompt is embedded with Gemini `gemini-embedding-001` (768 dimensions) and cached by text hash, so regrouping embeds only new or edited prompts. Prompts are then grouped by deterministic average-linkage clustering (cosine ≥ 0.87).
- **Human edits win:** renamed topics keep their names, and prompts moved by hand (to a topic, a new topic or no topic) are pinned and never moved by regrouping. Topics with pinned prompts attract similar prompts. Groups keep a topic's identity when they share at least half its members. Merging is supported, and empty topics are removed.
- **Names** come from words most prompts in the group share (company names excluded). They are labelled "Auto-named" or "Renamed". Each run shows the model, the cut-off and how many prompts were embedded or left alone.
- **Dashboard:** "Visibility by topic" (mention rate, average position and leading competitor per topic), weakest first.
- Migration `prompt_topics` (two RLS tables; prompts gain `topic_id`/`topic_pinned`). Embeddings are metered as `embedding.texts`.
- **Live calibration** on 12 realistic B2B analytics prompts: cut-offs of 0.85 and 0.87 give the same sensible groups (tools and comparisons, retention and churn, funnels; 3 prompts alone). At 0.89 only one group survived.
- **Found and fixed while testing:**
  - Topic names showed word stems ("analysi") instead of the words as written.
  - A renamed topic that also held a pinned prompt lost its automatic members on regrouping.
  - Name word order depended on database row order; prompts are now processed in a fixed order.

### Phase 4 start, milestone 14: competitor page monitoring (2026-12-01)
- **Watched pages** (CMP-007, CMP-018; CMP-011 and CMP-017 partial; ADR 0015). On the Competitors tab you add a competitor URL, which must be on that competitor's domain or a subdomain (limit 30 per organization), and mark it as pricing, features, changelog, integrations, landing or other. A worker re-reads it daily; "Check now" runs it immediately.
- **Lawful fetching:** robots.txt is checked first for `StatwideBot`, per RFC 9309; a disallowed or unknown status means the page is not fetched, and the reason is shown. Fetches use the SSRF-safe fetcher (20 s, 10 MB).
- **Evidence:** readable HTML text is extracted (without scripts, styles, nav and footer). A snapshot is stored only when the text changes. An order-insensitive line diff records added and removed lines with before and after snapshots. The change page shows both sides, and members get a "competitor page changed" alert they can opt out of.
- **Protection:** snapshots and changes are insert-only. A page with recorded changes can be paused, not removed. The dispatcher uses the read-only scheduler context and per-tenant claims.
- **Live check:** PostHog, Amplitude and Mixpanel pricing pages give 271, 764 and 2,142 lines of real text. Two loads three seconds apart were identical on all three, so there were no false changes. Mixpanel's page exceeded the first 3 MB limit, so the limit was raised to 10 MB.

### Phase 4, milestone 15: competitor pricing (2026-12-01)
- **Structured competitor pricing** (CMP-008, CMP-G04; CMP-G03 and DIF-09 partial; ADR 0016). Every new snapshot of a watched pricing page is read for plans.
  - **What the model does:** it gets the page text as numbered lines and may only cite line numbers for each plan's name and price.
  - **What the code does:** it checks that the name is on the cited line, then reads the price from the verbatim line: amount, currency, period, per-unit, or free, custom, or not stated. Plans repeated in comparison tables are de-duplicated.
- **Changes:** plan added, removed or price changed, compared on what is stated, not on wording. A "competitor changes a plan or price" alert can be switched off. A page that suddenly shows no plans is not reported as all plans removed.
- **Reliability:** extraction is best-effort inside the page check. A failure is recorded and can be retried with "Read pricing". Each extraction is metered against the monthly budget, and its raw response is stored and reused on retry.
- **UI:** a "Competitor pricing" card shows each plan with the page's own price text, the parsed reading, and the evidence lines and model used.
- Migration `competitor_pricing` (three RLS tables).
- **Live check:** on PostHog, Amplitude and Mixpanel pricing pages, every plan name and price text was on the page; about 1.5–2 s and 4.7k–15.3k input tokens per page. Mixpanel's comparison table repeated every plan, so plan de-duplication was added. Two parser bugs were found by unit tests and fixed: "Everything in Free" was read as a free price, and "$0" vs "Free" counted as a price change.

### Phase 4, milestone 16: competitor discovery (2026-12-01)
- **CMP-001 competitor discovery** (ADR 0017). On the Competitors tab, "Scan N answers" reads stored AI answers (last 30 days, 25 per run, each answer once) for the software companies they name.
  - **What the model does:** it cites numbered answer segments and estimates whether each company is presented as an alternative for what the brand sells (its description).
  - **What the code does:** it keeps a name only if it appears word for word in a cited segment, and drops the brand and tracked competitors (names, aliases, domain labels, also inside longer names).
- **Suggestions:** ranked by **measured** distinct answers. "Likely competitor" (an AI estimate, majority vote across answers) is listed first and other tools are collapsed. Each suggestion quotes its evidence and links to the answer. Track creates the competitor; Dismiss hides it for good.
- **Reliability:** each scan is metered against the monthly budget, its raw response is stored and reused, and failed scans are retried on the next run.
- Migrations `competitor_discovery` and `answer_entities_competes` (three RLS tables).
- **Live check** on three real Gemini answers: 9–17 verified names per answer, tracked PostHog excluded. The first version suggested mostly complementary tools (Excel, Google Sheets, WordPress), which led to adding the "competes" judgement. With a product-analytics category, only Heap was flagged as a likely competitor. Parenthesized variants such as "Google Analytics (GA4)" now group with the plain name.

### Phase 4, milestone 17: competitor features and integrations (2026-12-01)
- **CMP-009/010 and CMP-G05** (ADR 0018). Watched pages of type features or integrations are read after every new snapshot. The model cites line numbers for each feature or integration, and code keeps a fact only if its name is on that line (length limits; up to 150 features and 400 integrations per page).
- **Changes:** added and removed features and integrations are recorded per page, with a new opt-out alert.
- **Integration matrix:** a deterministic table of which competitor lists which integration (literal names). Only competitors whose page was read are columns, and "—" means not listed on that page.
- **Shared helper:** the stored-response, budget, call and metering logic is now shared by pricing and facts.
- Migration `competitor_facts` (three RLS tables).
- **Live check:**
  - amplitude.com/integrations: 102 integrations and 18 features, 14 s.
  - mixpanel.com/integrations: 30 integrations.
  - posthog.com/product-analytics: 72 features and 48 integrations.
  - Every kept fact was on its cited line. The first cap of 120 facts per page dropped real items (Redshift, Error Tracking), so caps are now per kind and higher.

### Phase 4, milestone 18: feature comparison (2026-12-01)
- **CMP-G09 feature comparison** (ADR 0019). "Compare features" groups the verified features of every competitor by meaning: Gemini embeddings, cached per feature key and metered, with the same deterministic average-linkage grouping as topics at a cut-off of 0.88.
- **Display:** the matrix shows capabilities listed by two or more competitors, each cell in that competitor's own words with its page line. Features listed by only one competitor appear per competitor. Group names are the shortest member name, verbatim; there is no AI-written text.
- Migration `feature_groups` (three RLS tables).
- **Live calibration** on 133 real PostHog and Amplitude features:
  - 0.85 merged dashboards with heatmaps;
  - 0.90 lost session replay and surveys;
  - 0.88 gave 10 shared capabilities (funnels, retention, session replay, surveys, experimentation, A/B testing and more), two of them debatable.
- A unit test caught locale-dependent name tie-breaking ("funnels" vs "Funnels"); it is now code-point order.
- **The live e2e run (Neon, real PostHog page) found two bugs, both fixed:**
  - Writing about 100 groups one query at a time hit the 10 s transaction timeout; it is now two bulk inserts.
  - A single over-long plan name made a whole pricing response invalid; the schemas for pricing, entities and facts now accept long names, and code-side verification drops them (regression tests added).

### Phase 4, milestone 19: competitor battlecards (2026-12-01)
- **DIF-05 battlecards** (ADR 0020), linked from each competitor.
  - **Evidence pack (code):** code writes numbered fact sentences from stored data, each with a source link: visibility versus the brand, prompts the competitor wins, sentiment counts, descriptors and critical excerpts, plans with verbatim prices, integrations, shared and unique capabilities, and changes in the last 90 days.
  - **Bullets (model):** Gemini writes section bullets that must cite that evidence.
  - **Verification (code):** it removes unknown citations, drops bullets with no valid citation or with a number not present in the cited evidence, and caps length and bullets per section.
- **Insufficient evidence:** with fewer than 3 facts there is no model call, and the card explains what to collect.
- **Storage:** cards are an insert-only history; each generation is one metered call.
- Migration `battlecards`.
- **Live check:** on a 13-item pack (real Amplitude plans, features and phrases plus illustrative numbers), 12 of 12 bullets were cited and supported; 3.8 s and about 1,200 tokens. The model left the talk track empty where the evidence gave no basis for one.
- **Phase 4 status:** the exit criterion ("competitor changes detected with before/after evidence; battlecards cite evidence") is met. Remaining Phase 4 items: CMP-005 prompt overlap, CMP-006 content research, CMP-012 positioning, CMP-016 strengths and weaknesses synthesis, DIF-01 product graph (partly covered by plans, features and integrations), and the brand's own product data.

### Phase 5 start, milestone 20: AI crawler and AI referral analytics from access logs (2026-12-01)
- **Access-log upload** (CRW-010; ADR 0021) on the Website tab: Apache/nginx combined format, plain or gzip, up to 10 MB (the proxy's default request buffer).
- **Processing:** the worker streams the file with a 300 MB decompressed cap and aggregates incrementally. Aggregates and status commit together, then the file is deleted. Only aggregates are kept: no IP addresses, and query strings are stripped.
- **AI crawler activity** (CRW-001/003/006, CRW-004/005/024 partial): requests, errors and most-read pages per crawler.
- **Verification** (CRW-002): each request is checked against published IP ranges (OpenAI ×3, Googlebot, Perplexity ×2, Bingbot), with all seven range files confirmed live, and reported as verified, likely spoofed or not verifiable.
- **AI-referred visits** (CRW-011): by assistant and landing page.
- Overlapping uploads are reported, and deleting an upload deletes its counts.
- Migration `crawler_logs` (four RLS tables).
- **Found and fixed during the milestone:**
  - The first version held the whole decoded log in memory (195 MB heap for 200,000 lines); streaming brought that to about 1 MB.
  - A gzip bomb could have expanded without limit; it is now capped and tested.
  - Writing aggregates and deleting the file separately could double-count on retry; they now commit in one transaction.
  - A 25 MB upload limit would have been silently truncated by the proxy's 10 MB buffer; the limit is now 10 MB.
  - **Shared storage bug, found by e2e:** a relative `STORAGE_LOCAL_DIR` resolved against each process's working directory, so the web app (`apps/web`) and the workers (`apps/workers`) used different folders. Uploads written by web were "missing" in the worker. It now resolves against the monorepo root (unit-tested); the existing 193 files were copied to `/.storage`. The old `apps/*/.storage` folders can be deleted.
- **Blocked:** CDN connectors (CRW-009, CRW-INT-*) need customer CDN access.

### Phase 6 start, milestone 21: FactCheck (2026-12-01)
- **Facts tab** (ADR 0022): a claim registry (FCT-CE01/02/05, CE03 partial) and FactCheck issues.
- **When answers are checked:** during monitoring, answers that mention the brand are checked against active claims (best-effort, metered, checked once, retried on failure). "Check recent answers" backfills 30 days.
- **Model and code:** the model cites answer segments and claim ids. Code keeps a judgement only if:
  - it is about the brand (section-aware attribution);
  - for prices, the answer states a different price or kind of price.
- **Issues** (FCT-002, FCT-011, FCT-013): one per wrong statement, with occurrences. Severity: pricing and certification high, raised at 3+ answers. Each issue shows the answer's words next to the claim with a link, and can be resolved, dismissed or reopened; it alerts on new and returning statements.
- **Exit criterion met:** a wrong pricing claim repeated in two answers creates one high-priority issue linked to the answers and the claim's source (integration-tested).
- Migration `factcheck` (four RLS tables).
- **Live check, which caught a real flaw:**
  - Gemini judged a real list-style answer correctly: three supports, plus "Free Tier Available" contradicting "no free plan".
  - The first verifier discarded all four. Section attribution was misled by "Similar to Amplitude" inside Mixpanel's section, and the price rule needed a number.
  - Both are fixed and regression-tested; this also improves sentiment, which shares the attribution. The same stored response now keeps 4 of 4.
- A unit test also found the segmenter merging "costs $59. Rival costs $49." into one segment. It was fixed, and the sentiment and entity versions were bumped.

### Phase 7 start, milestone 22: Content Studio (2026-12-02)
- **Content tab** (ADR 0023): briefs; drafts written by an AI model only from the brand's claims plus, for comparisons, the measured competitor evidence pack.
- **Versions** are immutable and each one gets:
  - flags for numbers that appear in no evidence;
  - rule-based checks (`content-score-v1`).
- **Editor:** Markdown with an HTML-escaping preview.
- **Review and approval:** a different approver is required, except for owners, and that exception is audited.
- **WordPress publishing:**
  - an encrypted application password, verified in the worker;
  - draft, published or scheduled posts;
  - one post per document, updated on republish and recovered after a crash;
  - rollback, history and failure alerts.
- **Exit criterion met:** brief → draft → approval → publish to a real WordPress 6.8 test site.
  - Covered by integration tests with a fake WordPress (6 tests, including the lost-response retry) and by e2e against the Docker WordPress.
  - Live client checks against the same WordPress: create, update, schedule, find by title after a crash, 404 and bad password. A private origin not on the dev allowlist stays blocked.
- **Live Gemini draft:** factually grounded (0 invented ids). It exposed two flaws in our checks, both fixed: "B2B" was flagged as a number, and FAQ pages were scored on H2s.
- Migration `content_studio` (five RLS tables). New env vars: `SECRETS_ENCRYPTION_KEY`, `CMS_DEV_ALLOWED_ORIGINS`, `GEMINI_CONTENT_MODEL`.

### Phase 8 start, milestone 23: opportunities and projects (2026-12-02)
- **Opportunities tab** (ADR 0024): ten rule-based detectors over stored data.
  - Each opportunity shows the rule, the numbers and evidence links, with a documented score formula.
  - Deduplicated across runs, with dismiss, snooze and reopen. Opportunities auto-resolve only when their detector had enough data to decide.
  - Runs daily for monitored brands, and alerts at scores of 70 or more.
- **Projects tab:** objectives, owners, due dates, tasks with assignees, comments and an activity feed.
- **Converting an opportunity:** creates a project with a first task and a tracked metric.
- **Results:** a baseline from the previous 14 days of answers when tracking starts; "now" is measured with the same definition, and a change needs 5 or more answers on both sides.
- **Exit criterion (part) met:** opportunities convert to tasks with baselines. Covered by an integration test over two weeks of answers produced by the real pipeline.
- Emerging-topic detection (AGT-06) is blocked on licensed demand data. Migration `opportunities_projects` (six RLS tables).

### Phase 8, milestone 24: AI Marketing Analyst (2026-12-02)
- **Analyst tab** (ADR 0025): the model plans calls to nine read-only tools (at most 2 rounds of 6). The tools run as the asking member (permissions re-checked when the job runs) on a brand fixed by the conversation.
- **Answers:** the model writes cited paragraphs and next steps; code keeps only statements citing existing results whose numbers appear in them, and removes links. Every tool result is shown with the answer, and "Create project" turns a suggestion into a project.
- **Privacy:** conversations are private (row-level security on organization and user).
- **Cost:** up to 3 metered model calls per question, checked against the budget.
- **Phase 8 exit criterion met:** answers cite tool results, and the injection suite passes (compromised plan and compromised answer, integration-tested).
  - Live Gemini against injected data ignored the injection and needed no removals.
  - Opportunities convert to tasks with baselines (milestone 23).
- Migration `analyst` (two tables with user-scoped RLS).

### Phase 9 start, milestone 25: agent workflows (2026-12-02)
- **ADR 0026:** the workflow engine is a Postgres state machine on pg-boss (not Temporal, Step Functions or Inngest), because run and step history stay tenant rows under RLS and no new infrastructure is needed.
- **Agents tab:** versioned workflows built from allowlisted steps (read tools, find opportunities, AI summary, condition, approval, notify, create project, publish approved content).
  - Created from templates; edited as validated JSON with a readable flow view.
  - Manual or daily/weekly runs that act as a member, with permissions re-checked before each step.
- **Runtime:** one checkpointed step per job under a row lock.
  - Pause, resume, cancel, retry; approvals by someone other than the principal (owners excepted, audited).
  - Budgets for steps, AI calls and active time end runs as `limit_reached`.
  - Side effects are never re-run automatically after a crash; there is a full step history.
- **Phase 9 exit criterion met** (integration-tested): a scheduled workflow runs, pauses for approval, resumes after approval, and never exceeds its budget.
  - The safety suite covers: non-allowlisted tools, publishing without approval, self-approval, viewers, removed principals, other organizations, version pinning, and interrupted side effects.
  - The test also found and fixed a bug: a resumed run never continued.
- **Not built:**
  - **Blocked on credentials or licensed data:** Slack, email, Google Drive, GitHub, search.
  - **Planned:** loops and iterations, natural-language workflow creation, a drag-and-drop canvas, event triggers.
- Migration `workflows` (five RLS tables + scheduler read policy).

### Phase 10 start, milestone 26: sheets and skills (2026-12-02)
- **Sheets tab** (ADR 0027):
  - Rows are pasted as CSV/TSV, with AI columns computed one AI call per row and a cost estimate before each run.
  - Batches of 25 (5 at a time); each cell has its own status, error and provenance.
  - Failures are isolated to their row, and re-runs compute only new, changed or failed rows (input hash).
  - At the monthly budget, the remaining rows become skipped and the run halts.
  - Templates, filters, and formula-safe filtered CSV/JSON export.
- **Skills** (org Library): versioned instructions attached to AI columns, with the version recorded per cell; a platform library provides editable copies.
- **Phase 10 exit criterion met** (integration-tested): a 1,000-row AI column ran with per-row status (998 done, 2 isolated failures) and a filtered export. The re-run touched only the 2 failed rows, and a 30-call budget halted 100 rows at 30.
- **Performance fix found by the test:** queuing a run upserted one cell at a time inside a transaction, which is too slow for 2,000 rows on Neon. It now uses two bulk statements.
- **Not built:** formula columns, variant comparison, pushing rows into prompts, bulk page/content operations, real-time co-editing. Collaboration (shared reports, comments) comes next.
- Migration `sheets_skills` (seven RLS tables).

### Phase 11 start, milestone 28: advertising (2026-12-02)
- **Ads tab** (ADR 0028): import real campaign exports from Google Ads, Meta and LinkedIn (exact money in micros; newer exports replace restated days).
  - Derived metrics show their date window and source file.
  - Rule-based recommendations, with an alert on high priority.
  - Budget changes: proposed by members, approved by someone else, executed **at most once** through a platform connector, and audited.
- **Exit criterion partly met:**
  - "Executes once and is audited" is integration-tested: an approved change delivered twice is applied once, with the audit trail requested → approved → executed.
  - Live sync and execution are **Blocked**: they need a Google Ads developer token, Meta App Review (ads_management) or LinkedIn MDP access, which only the customer can obtain. Without them, approved changes end "blocked" and say what is needed.
- **Not built:** ad groups, creative drafts, competitor ad libraries, audience suggestions; OpenAI Ads has no official API.
- Migration `ads` (four RLS tables).

### Milestone 39: Meta ads integration (2026-12-04)
- **Connection** (META-01..06, ADR 0043): Facebook Login, then a long-lived token stored encrypted. Tokens go only in the Authorization header, and an expired or revoked token marks the connection for reconnection.
  - Ad accounts are linked per brand.
  - A daily Insights sync (28 days, replaced) gives exact micros, with conversions counted once.
  - Approved budget changes go to the campaign with the exact name, in the currency's minimum units; ad-set budgets are refused.
  - **Conversions API:** Lead on capture, plus QualifiedLead and ConvertedLead on status changes, with hashed data and event ids.
  - **Lead Ads:** a signed webhook with a page-scoped read-only lookup; leads are deduplicated per site.
  - **Audience:** a full replace of AI-sourced leads, hashed emails only.
  - UI: Ads › Connect Meta.
- **Tests:** integration 7, against a fake Graph API, and unit 6 (including the login-configuration URL).
- **Verified live on 2026-12-05.**
  - Set up in Chrome:
    - Meta developer account registered;
    - app "Statwide" (1522017933132197) created with the Marketing API use cases;
    - Facebook Login for Business configuration 1657496116180180 created with 7 permissions.
  - Connected from a production build on `localhost:3101`; the connection is stored encrypted.
  - Ad account `act_431690248918400` (INR) linked. `meta.sync-insights` succeeded against the real Insights API: 0 days, because the account has no campaigns in the last 28 days.
- **Found during setup:**
  - Facebook Login for Business needs `config_id` (`META_LOGIN_CONFIG_ID`) instead of a scope list. Added.
  - Meta discards `http://localhost` redirect URIs, but allows them automatically in development mode.
  - `pages_manage_metadata` is only offered through the "Capture & manage ad leads" use case (Permissions › Add).
- **Set up and verified live on 2026-12-06:**
  - Business portfolio "Statwide" (1666500468274792); its email confirmation is pending.
  - Facebook Page "Statwide" (1491866927343934).
  - Web pixel/dataset "Statwide website" (1677196507273952) on `act_431690248918400`.
  - **Conversions API verified:** a labelled test lead on the Snitch site ran `meta.capi-event`, Meta returned `events_received: 1`, and Events Manager › Test events showed "Lead · Processed · Server" (test code TEST97903).
  - `pages_manage_metadata` was added through the "Capture & manage ad leads" use case and to login configuration 1657496116180180, which now has 8 permissions. Reconnected with only that page and business.
  - **Lead Ads:** page subscribed and saved; all 8 permissions granted.
- **Still to do:**
  - Lead Ads delivery needs a public webhook URL (`/api/integrations/meta/webhook`) set in the app's Webhooks after deployment, then a test with Meta's Lead Ads testing tool.
  - The audience sync needs Meta's Custom Audience terms accepted in Ads Manager.
  - Remove the test event code before going live.
  - App Review, before other businesses can connect.
- **Migration** `20261204170000_meta_integration`, with RLS on `ad_platform_connections`, plus scheduler and `app.meta_page` read policies. Applied to local Docker and **Neon dev**.
- **Also:**
  - The writer interface now passes organization and account (the existing ads test was updated).
  - The Meta connection file was split to stay under 300 lines.
- **HubSpot lead push verified live:**
  - Optional scope approved in the AGP CRM test account's Data Permissions; reconnected; push turned on.
  - A labelled test lead showed "HubSpot: sent".
  - The contact `leadpush-test@example.com` exists in HubSpot.
  - Migrations 39–42 applied to Neon dev.

### Milestone 38: Results by source, HubSpot lead push, website assistant (2026-12-04)
- **Results by source** (RES-01, ADR 0040), under Revenue › Results:
  - One row per AI assistant, ad platform (matched by utm_source or referrer) and other channel.
  - Columns: visits, leads, qualified, won, spend per currency, and cost per lead and per won lead (single currency only).
  - A pure function, unit-tested, plus an integration test with imported Meta spend.
- **HubSpot lead push** (LEAD-04, ADR 0041):
  - Contact write access is an optional OAuth scope; granted scopes are stored per connection.
  - "Send new leads to HubSpot" is refused without write access (the page offers to reconnect).
  - Job `leads.push-crm`: PATCH by email without blanking fields, POST on 404 (`lifecyclestage=lead`), and PATCH on 409.
  - The status is shown on each lead. Refusals are recorded and not retried.
  - The shared transport now allows PATCH.
  - The simulated HubSpot grants or refuses the scope.
  - **To do:** run `hs project upload` with the new optional scope, then reconnect.
- **Website AI assistant** (LEAD-05, ADR 0042):
  - The tracking script renders a chat widget (shadow DOM, text only) when the tag has `data-assistant` and an admin enabled it.
  - `/api/assistant` applies site-key, host and Origin checks; rate limits of 6 a minute per visitor and 600 an hour per site; 500-character messages and 20 per conversation.
  - Replies come only from active claims and the brand description. Visitor text is fenced, and history is server-side.
  - `verifyReply` strips links and markdown and replaces any reply with an unsupported number.
  - Each reply uses one plan AI call; with no budget, model or facts, it offers contact instead.
  - Conversations are stored (`assistant_conversations`), linked to the lead left in the chat, and listed on Revenue › Assistant.
  - The privacy policy is updated.
- **Bug fixes found by the tests:**
  - The public assistant read the brand name through the site-key context, which RLS correctly blocks; it now reads it inside the tenant.
  - Another organization's brand id produced an unhandled database error instead of "not found".
- **Migrations:** `20261204150000_crm_lead_push` and `20261204160000_sales_assistant` (new table with RLS). Local Docker only.
- **Tests:**
  - unit: results 2, assistant verification 3, instruction 2;
  - integration: results 2, lead push 4, assistant 4;
  - e2e: assistant chat on a simulated site, answer from a fact, email to lead, conversation and results.

### Milestone 37: Lead capture (2026-12-04)
- **Capture** (LEAD-01, ADR 0039): forms marked `data-lead-form`, or `agp.lead({...})`, send a copy of each submission through the existing tracking script to `POST /api/leads`. The form still submits normally.
- **AI labels:**
  - **direct:** the submitting visit came from an AI assistant;
  - **assisted:** an earlier visit within the lookback did;
  - **none.**
  
  The visitor's identity hash is set too, so CRM attribution joins the same person later.
- **Privacy and abuse:**
  - Password, card, IBAN, ID-number and token fields are never read (browser) and dropped (server). At most 20 extra fields are kept.
  - Do Not Track still lets a chosen submission through, but with no visit history.
  - Spam and abuse controls: a honeypot, allowed hosts plus Origin, rate limits, a 16 KB limit, and repeats within 10 minutes merged without blanking fields.
- **Alerts:**
  - in-app `lead.captured`, without contact details;
  - a webhook event;
  - a sales email (job `leads.notify-sales`) with the details, only to members with `revenue:read` who have the alert on.
- **Leads page** (Revenue › Leads):
  - filter by AI involvement with counts;
  - status: new, contacted, qualified, won, lost or spam (`lead:manage`, members);
  - delete (`revenue:manage`);
  - formula-safe CSV;
  - setup instructions.
  
  The privacy policy now lists lead-form data.
- **Migration** `20261204140000_leads`: one table, with RLS. Applied to local Docker only.
- **Bug found by the integration test and fixed:** a quick second submission blanked fields from the first one. Repeats now only add to it.
- **Test-only setting:** the e2e test runs the real script on a simulated customer site. Chrome blocks public sites from loading localhost (Local Network Access), so that spec disables the check. Production is unaffected, because the app is public.
- **Tests:**
  - unit 4: field sanitizing and the tracker;
  - integration 4: labels, alerts and emails, abuse, permissions and CSV;
  - e2e 1: a real browser arriving from ChatGPT.

### Milestone 36: Competitor ad research and AI ad copy (2026-12-04, built by a parallel session)
- **ADV-07 AI ad copy: Tested.** Draft-only copy for Meta, Google Search responsive search ads and LinkedIn, written from FactCheck claims, the brand description and the landing page.
  - Code checks character limits, unsupported numbers, risky wording, and copying of competitor ads.
  - Approval needs `ads:approve`. Approved copy exports to CSV (Google Ads Editor columns for responsive search ads).
  - **Live check (2026-12-04):** one Gemini run for Google responsive search ads and Meta produced 4 drafts, and all 4 passed verification.
- **ADV-08 Competitor ad research: Partial.**
  - The Meta Ad Library API covers only commercial ads delivered in the EU and UK. Google and LinkedIn have no API, so those markets use manual capture with a screenshot, plus links to their ad libraries.
  - Insights are rule-based: active ads, ads new in the last 7 or 30 days, ads running 30+ days, and landing domains. A new alert `competitor.ads_new` was added.
  - **Live Meta sync is not verified:** there is no `META_AD_LIBRARY_ACCESS_TOKEN` yet.
- **Migration** `20261204130000_competitor_ads`: 4 tables with RLS. Applied to local Docker only, **not yet to Neon**.
- **Decision record:** ADR 0038.
- **Feature inventory regenerated:** 154 Tested, 46 Partial, 9 Blocked, 202 Planned, of 414.
- **Gates** (that session's run): unit 348, integration 213 of 213, e2e 25 passed / 3 skipped.

### Milestone 35: Launch readiness, first part (2026-12-04)
- **Deployment, single server (ADR 0036).** The AWS Free plan only allows Sydney, so production is one EC2 server in Sydney with Neon in the same region.
  - One `Dockerfile` image runs both web and worker. Docker Compose adds Caddy for automatic HTTPS.
  - `provision.sh` (AWS CLI, idempotent) sets up: budget alerts, key pair, security group, encrypted disk, IMDSv2, Elastic IP and daily snapshots kept 7 days.
  - `deploy.sh` uploads the source, builds on the host, migrates, rolls out and waits for health. The previous image is kept for rollback.
  - The image was rehearsed locally: migrations, a healthy web container with security headers, and the worker on every queue.
  - Runbook: `docs/operations/deployment.md`.
- **Infrastructure created:**
  - AWS account with $100 Free plan credits;
  - Neon project `statwide-prod` (Sydney, Postgres 18), still empty;
  - SSH deploy key on the developer machine.
  
  The server waits on AWS account verification (up to 2 days).
- **Security review** (`docs/security/security-review-2026-12.md`):
  - The dependency audit is clean after pinning the patched `cross-spawn` and `effect`.
  - Production now sends a content security policy (Paddle allowed), `frame-ancestors 'none'`, `X-Frame-Options` and other browser headers.
  - Session, client-IP, secrets and server-exposure checks are recorded in the review.
- **Email** over any SMTP provider (`SMTP_URL`, `EMAIL_FROM`):
  - password reset (1 hour; sessions revoked; same response for unknown addresses);
  - email verification on sign-up (`AUTH_REQUIRE_EMAIL_VERIFICATION=on` makes it required);
  - invitation emails, with the copyable link kept as a fallback.
  
  Without SMTP, development logs the message and production refuses to pretend it was sent. Auth emails never throw into the request.
- **Public pages:** home, pricing (from the real plan definitions), terms, privacy, refunds (14 days, through Paddle) and contact.
  - Business details come from `COMPANY_*` and `CONTACT_EMAIL`, and the pages show which ones are missing.
  - The legal texts are drafts based on what the app actually does, and **need legal review**.
- **Data rights:** owner-only organization **export** (JSON; secret and hash columns excluded; tables discovered from the schema) and **deletion** (type the name to confirm; blocked while a paid plan is active; every tenant table cascades).
- **Product renamed to Acknowleg** (ADR 0037, done by another session); package scope `@acknowleg`. Renamed again to Statwide on 2026-12-08 (ADR 0044).
- **Tests:**
  - unit: email 3 and the `org:export` permission;
  - integration: organization lifecycle 4;
  - e2e: password reset and public pages with export and delete through the UI.

### Milestone 34: Billing with Paddle (2026-12-04)
- **Plans** (ADR 0034 and 0035): Free, Starter $99 and Growth $399 per month in USD.
  - Built first on Stripe, then moved to **Paddle** (merchant of record) because new Stripe accounts in India are invite-only. The plan and limit design is unchanged.
- **Checkout:** the server creates a Paddle transaction tagged with the organization; Paddle.js opens the overlay; on completion the page syncs the subscription.
- **Other pieces:** Paddle customer portal; signed `subscription.*` webhooks (customer and organization must match; each event once); `paddle:setup` creates the prices.
- **Limits:** operator override, then plan, then Free. The app still cannot write `entitlements`; a first draft tried, the database refused, and the design was kept.
- **Paddle sandbox account set up in the browser:**
  - public client-side token stored in `.env`;
  - default payment link set (required before Paddle creates transactions; placeholder in sandbox).
- **Integration-tested** against a simulated Paddle: 5 tests, including a Paddle customer shared by two organizations of one owner.
- **Verified live in the Paddle sandbox (2026-12-04):**
  - `paddle:setup` created the Starter and Growth prices.
  - "Choose Starter" opened Paddle's overlay on the Billing page, which calculated Indian GST itself: $83.90 plus $15.10 GST = $99.00.
  - A sandbox test-card payment returned to `?checkout=success`. The sync showed **Starter, active, 100 prompts and 3,000 calls, renews Jan 4, 2027**.
  - "Manage billing" opened Paddle's customer portal for that subscription.
  - The default payment link placeholder was accepted in sandbox.
- **Webhooks** need the public deployment. Live payments need Paddle's business and website review.
- Migrations `billing`, `billing_paddle`, `billing_shared_customer`.

### Milestone 33: Webhooks and idempotency keys (2026-12-04)
- **Webhooks** (ADR 0033): the 13 alert kinds plus a test event.
  - Transactional outbox in `notifyMembers`: nothing is sent for rolled-back work, and member alert preferences don't suppress webhooks.
  - A dispatcher runs every minute (scheduler RLS: deliveries only). Sending is signed (Stripe-style `t=,v1=`), retried 1 min → 24 h then failed, and endpoints are switched off after 50 failures.
  - Admin page with secret shown once, test events, pause, rotation, delete with confirmation, delivery log.
- **Idempotency keys** on API POSTs: claimed before running, 24-hour replay with `Idempotent-Replayed`, 409 on a different body or a concurrent duplicate, released on errors.
- **E2E flake fixed:** the revenue spec waited on a number that also appears in the "All leads" column, so it sometimes moved on before attribution finished. It now waits for the Direct column.
- **Not built:** delivery-log retention, manual redelivery of failed events, Stripe billing (needs your account).
- Migration `webhooks_idempotency`.

### Milestone 32: Public API and MCP (2026-12-04)
- **API keys** (ADR 0032): a key acts as its creator, limited to its scopes. Only the hash is stored and the key is shown once. Keys can be revoked or expire, and stop working when the creator leaves.
  - Scopes are enforced inside `can()`, so every domain service applies them; there is no separate authorization path.
  - Key lookup by hash runs in its own RLS context.
- **REST `/api/v1`:** brands, visibility, prompts (list and create), runs (list and trigger), shopping, revenue.
  - A key for another organization gets 404.
  - Rate limits: read 120, write 30, trigger 10 per minute, with RateLimit headers.
  - OpenAPI 3.1 at `/api/v1/openapi.json`, with a contract test between documented paths and route files.
- **MCP** at `/api/mcp`: stateless Streamable HTTP, 7 tools over the domain services, origin check.
- **Phase 14 exit criterion met:**
  - cross-tenant and scope-misuse tests pass at the database level (5 integration tests) and over HTTP (end to end);
  - MCP tools call the domain services.
- **Not built:**
  - webhooks and exports;
  - idempotency keys;
  - cursor pagination;
  - MCP OAuth (keys only for now);
  - Stripe billing, which needs your Stripe test account.
- Migration `api_keys`.

### Milestone 31: Shopping visibility (2026-12-04)
- **Shopping tab** (ADR 0031): catalog products found in the brand's collected AI answers, by rules `products-v1`.
  - A title phrase counts; two-word titles count only with the brand named; one-word titles count only by link.
  - Also shown: engines, linked or not, best position, and price accuracy against the catalog range, with wrong prices listed.
- **Listing health** (`catalog-health-v1`) with a fix per issue.
- **Shopping prompts** from chosen products (fixed templates).
- **Scanning:** best effort after every answer, and re-scanned after catalog syncs or on request.
- **Found by unit tests:** "a gift card" in an answer was being taken for the store's "Gift Card" product. Fixed with the brand-named rule.
- **Found in the first live run (Gemini, 2 shopping prompts):** both answers only repeated the product name and said they could not confirm it, yet v1 showed "2 products appeared".
  - Rules `products-v2` mark mentions as *prompted* and *unrecognized*, including a disclaimer in another sentence. Only unprompted, recognised mentions count.
  - Both live answers are now classified correctly. Regression tests use Gemini's exact sentences.
- **OpenAI:** every run fails with "You have no credits remaining", so only Gemini answers are collected until billing is added.
- **Phase 13 exit criterion:** the real Shopify development-store catalog (17 products) is monitored on real Gemini answers.
  - No product is mentioned, which is expected: these are sample products in a password-protected store.
  - Mention, link and price detection are integration-tested through the real prompt-run path.
- **Not measured:**
  - ChatGPT or Google Shopping placements (no official API);
  - Amazon (needs a terms-of-service review);
  - product structured data.
- **Possible false flag:** "Not on the online store" may misfire for password-protected development stores.
- Migrations `product_mentions`, `product_mention_context`.

### Milestone 30: Revenue attribution (2026-12-04)
- **Revenue tab** (ADR 0030): first-party tracking script `/t.js` and collect endpoint `/api/t`.
  - The site key works only for the allowed hosts and a matching Origin. Browsers with Global Privacy Control or Do Not Track aren't tracked. Rate limited.
  - Visits become sessions, classified by channel (`channels-v1`), with the AI assistant identified by referrer or `utm_source`.
- **CRM exports:** contact and deal CSVs from HubSpot, Salesforce or Pipedrive. Emails are hashed with a per-site salt and never stored; a test scans the tables for them.
- **Model `ai-touch-v1`:** each lead is labelled direct, assisted or influenced, with lookback and evidence.
  - The funnel shows leads, qualified, pipeline, won deals and revenue per class and per currency, with no blended total.
  - Also: AI traffic by assistant and landing page, contribution by page and assistant, and buyer journeys.
- **Permissions:** `revenue:read` (members) and `revenue:manage` (admins; customer data).
- **New isolation guard:** every table with `organization_id` must have RLS enabled and forced. It passes for all of them.
- **Not built:**
  - Salesforce, Pipedrive, GA4 or Stripe connectors;
  - prompt-level contribution;
  - predictive visibility.
- **HubSpot connector:** "Connect HubSpot" (OAuth), "Sync now" and "Disconnect".
  - Read-only sync of contacts and deals: paged, hashed, 30-minute tokens refreshed under lock. The app is in `integrations/hubspot-app`, built with `@hubspot/cli` because legacy apps are closed to new accounts.
  - Integration-tested against a simulated HubSpot: 3 tests.
- **Phase 12 exit criterion met, verified live on 2026-12-04:**
  - A real HubSpot developer test account (AGP CRM test) was connected through HubSpot's approval screen.
  - A ChatGPT-referred visit to /pricing, identified as the HubSpot contact, plus the contact's won $9,900 deal, appear as **Direct** in the funnel, contribution and journey.
- **Not yet verified on a real record:** HubSpot's raw "AI referrals" source value.
- Migration `crm_connections`.
- Migration `revenue_attribution`.

### Milestone 29: Shopify (2026-12-02)
- **Connect Shopify store** (ADR 0029): OAuth install of one public app, verified by HMAC, a signed state cookie, nonce, shop and member. The offline token is encrypted.
- **Publishing:** approved content goes out as blog articles (draft, live, scheduled). Republishing updates the same article, a deleted article is recreated, and an article created by a crashed attempt is recovered.
- **Catalog sync:** up to 5,000 products.
- **Webhooks:** uninstall and redaction, in a database context limited to one shop (RLS).
- **Integration-tested** against a simulated shop: 5 tests, including forged callbacks and cross-organization isolation for webhooks.
- **Fixed before shipping:** a cross-tenant write hole in the first draft of the webhook policy (OR-ed policies).
- **Verified on a real development store (2026-12-04):** install, 17/17 products synced, hidden-draft article created.
- The live test exposed that Shopify rejects non-expiring tokens. Now fixed: expiring tokens with locked, rotating refresh (integration-tested).
- Webhooks need an HTTPS address, so they wait for the deployment. Real merchants need Shopify's app review, which needs the public deployment (Phase 15).
- Migration `shopify`.

### Phase 15 exit: deployed (2026-12-08)
- Product renamed to **Statwide** (ADR 0044). Single server in AWS ap-south-1 (Elastic IP 15.252.26.28; Docker Compose web, worker, Caddy) at `aeo.statwide.com`; database Neon `statwide-prod` (Singapore). Deploy with `infrastructure/single-server/deploy.sh 15.252.26.28`; see [deployment.md](operations/deployment.md).
- Shopify app version with `read_orders` released; HubSpot app connected; uptime check in GitHub Actions every 10 minutes.

### UI/UX redesign (2026-12-16)
- Review of the public site and app found a placeholder landing page, thin pricing, and navigation as the main source of clutter (4 product links vs 9 settings links in the sidebar; 15 overflowing brand tabs). Plan and principles: [ux-redesign.md](product/ux-redesign.md).
- Built: app shell with brand switcher and grouped brand sections, brand header, workspace settings frame, home dashboard from measured data, new landing, pricing and auth pages, logo and design tokens.
- Verified: typecheck and lint clean; 285 domain and 11 web unit tests; agency integration test; full e2e suite against the local database (all pass; specs that need live AI keys skip as in CI).
- Found: the repository `.env` points `DATABASE_URL` at the old Neon production database. The local preview and one e2e run used it before this was noticed (test accounts created there; 5 additive migrations applied before the connection dropped). Local runs now override it with `.env.example`'s Docker database.

### Phase 17, milestone 1: languages and store events (2026-12-11)
- Plan: roadmap Phase 17 (gap closure vs Profound and the sales layer), 10 steps in order of outside dependencies.
- **A7 multi-language:** `prompts.language` and `prompt_suggestions.language` (33 codes, `languages.ts`, client-safe export `@statwide/domain/languages`). Prompt text is sent unchanged; suggestions are written in the language; Visibility › By market (`computeMarketVisibility`). Mention matching fixed for scripts without spaces (Han, Kana, Thai, Lao, Khmer, Myanmar).
- **C1.7 store events:** collect event `t: "commerce"` (`add_to_cart`, `begin_checkout`, `purchase` with order id, value, currency); `tracked_sessions.cart_adds/checkouts`; `store_orders` gains `site_id`, `source` (`store` | `tracker`) and a check that exactly one origin is set. Purchases are ignored as orders when a store connection supplies orders. Results: cart and checkout visits per source.
- Not built: per-product cart contents; server-side purchase verification (the page vouches for tracker orders).
- **A16 scheduled client reports:** `report_links` gains `token_sealed` (AES-GCM, context `report:<org>`), `recipients`, `frequency`, `next_send_at`, `last_sent_at`, plus a scheduler read policy. Hourly `reports.dispatch-client-reports` queues due links (idempotency key per link and date); `reports.client-report-email` re-checks due, revoked and expired, renders through `getSharedReport` (without touching "last viewed") and moves to the next date. PDF is the browser's print of `/r/{token}` with print CSS, not a server PDF.
- **WhatsApp follow-up (C2.2):** `leads.whatsapp_opt_in` / `whatsapp_follow_up_at`, `tracking_sites.follow_up_whatsapp_template/_language`; tracker sends `wa: true` for a ticked `whatsapp_opt_in` checkbox; job `leads.whatsapp-follow-up` (`whatsappNumber` accepts only + or 00 international numbers). Tested against the simulated Cloud API; live needs a WhatsApp Business number and an approved template.
- **C2.5 e-commerce chat:** `catalog_products.cart_variant_id/available` (Shopify `variants(first: 1)`); `assistant/products.ts` `suggestProducts` (title ×3, description ×1, minimum 3, plurals, no-space scripts by title); products become evidence `P1..P3`; reply response gains `products`; widget renders text cards with https links only. Assistant settings moved to `settings.service.ts` (300-line rule). WooCommerce products are not in the catalog yet, so no Woo suggestions.
- **C2.6 AI-visitor retargeting:** tracker (opt-in `data-meta-retarget`) fires `fbq("trackCustom", "AIAssistantVisit", { assistant })` using `AI_REFERRERS`/`AI_UTM_NAMES` embedded at build; `createAiVisitorAudience` posts a website audience rule (event AIAssistantVisit, 30 days, excluding Purchase, `prefill`) and stores `ad_platform_connections.ai_visitor_audience_id`. Tested in a VM sandbox and against the fake Graph API; the rule format still needs one live check in Ads Manager.
- **C3.2 Salesforce and Zoho CRM:** `revenue/crm-oauth/` (providers: authorize URLs, PKCE, grants; token-store v2 bundle with `apiBase`/`authBase`, refresh under row lock, API host pinned; records: SOQL v62.0 and Zoho v8 with page tokens). One `crm.sync` job for every provider (`crm-sync.job.ts`; HubSpot fetch moved to `hubspot/records.ts`), daily dispatcher `revenue.dispatch-crm-sync` with a scheduler read policy on `crm_connections`. Callback `/api/integrations/crm/{provider}/callback`. Tested against simulated APIs; live needs developer orgs. Lead push stays HubSpot-only. Multi-currency Salesforce orgs use the default currency.
- **C3.1 / C3.4 live ad spend:** `ads/api/` (providers: Google OAuth with `adwords` scope + developer token, LinkedIn `r_ads r_ads_reporting`; token-store context `ads:<org>`; platforms: GAQL `googleAds:search` with page tokens, LinkedIn `adAnalytics` pivot CAMPAIGN daily, version 202511; job `ads.sync-spend` merges duplicate campaign-days and replaces 28 days; dispatcher `ads.dispatch-spend-syncs` 03:45 UTC). Connections reuse `ad_platform_connections` (platform google_ads | linkedin). Tested against simulated APIs; live needs a Google Ads developer token and LinkedIn Advertising API approval. Budget changes for these platforms stay blocked.
- **A17 agency mode:** `getAgencyOverview(userId)` reads each organization in its own tenant context with the person's role (max 50 organizations × 20 brands); page `/agency`. Report domains: table `report_domains` + context `withReportDomain`, DNS verification (CNAME or equal A records, resolver injectable), `/api/tls/ask` for Caddy on-demand TLS, `proxy.ts` limits other hosts to `/r/*`, `getSharedReport(..., { organizationId })` scopes links to the domain's organization (ADR 0048).
- Verified: typecheck and lint clean; 285 domain unit tests; 68 answer-engine unit tests; 282/282 integration tests (run in two halves).
- **Deployed 2026-12-16** (rollout 20261216132446, through 59b66b3): 4 migrations applied, Caddy reloaded with on-demand TLS, health 200, `/t.js` carries `AIAssistantVisit`, `/agency` redirects to sign-in, `/api/tls/ask` returns 404 for unknown hosts. Production env still lacks: Salesforce, Zoho, Google OAuth, Google Ads developer token, LinkedIn, Anthropic, Perplexity, Resend and `SMTP_URL` (empty, so scheduled report emails cannot send). Paddle keys are sandbox (`pdl_sdbx_`).

### Incident 2026-12-10: Neon free quota exhausted, site down
- Neon refused all queries ("exceeded the quota"): the pg-boss worker polls every few seconds, so the free compute never suspended. Health returned 503 until the switch.
- Fixed by moving production to Postgres 18 on the application server (ADR 0047): `agp_app` NOBYPASSRLS, 53 migrations, 108 RLS tables, port not published, secrets mode 600, daily `pg_dump` 02:30 UTC (14 kept; verified restorable). The previous Neon data (test and demo accounts) is not imported yet: Neon must accept connections first (monthly reset or a short upgrade); the URLs are kept on the server as `NEON_DATABASE_URL` / `NEON_DATABASE_APP_URL`.
- Deploys now run detached on the server (`rollout.sh`), followed with retried SSH calls; scripts keep LF endings (a CRLF shebang silently stopped the first detached rollout).
- Gap found: the GitHub uptime check never ran, because the repository is not pushed; the outage was not alerted.

### Phase 16, milestone 1: sales and conversion (2026-12-09)
- **Store orders** attributed to AI assistants from Shopify's customer journey; **ChatGPT Ads** as its own source (channel rules v2) with report import for spend; Results v2 with orders, revenue and cost per order (ADR 0045).
- **Conversion screen** (visibility → visits → leads and orders → revenue, per assistant) with **landing pages for AI visitors**.
- **Website assistant meeting booking**, **lead score**, **Slack alerts**, **weekly report** (email with revenue to members allowed to see it; in-app alert without).
- **Instant follow-up email to new leads (C2.2):** brand-written, sent from the brand name with reply-to; off by default; one per address per 30 days, none for spam, 200 per site a day; only a plain first name is merged.
- **Lead routing (C2.4):** round-robin among chosen members (cursor incremented under the site row lock), owner-only lead email, Owner column with reassignment, My leads / Unassigned filters.
- **WooCommerce orders (ORD-02):** reuses the WordPress connection (`config.orders = "woocommerce"`), `wc/v3/orders` with WooCommerce order attribution meta, job `woocommerce.sync-orders`, included in the daily order dispatcher and the weekly report. Tested against a simulated WooCommerce API; not yet against a real store.
- **BI export (A14):** `exportDataset` (results, visibility; 1–365 days; formula-safe CSV; currencies never summed), in-app download and `GET /api/v1/export/{dataset}`. New permission and API scope `export:read` (member and above). A key in `?key=` is accepted only when `export:read` is its only scope; Caddy keeps no access log.
- **White-label client reports (A17):** `report_links` (RLS by tenant, plus `app.report_token_hash` context that can read only the matching link), organization report name/colour/logo, public `/r/{token}` page rendered as the link's creator (summary figures only), permission `report:share` (admin and owner).
- **WhatsApp lead alerts (C2.4):** `whatsapp_connections` (one per organization, token encrypted, RLS), `notification_preferences.whatsapp_number`, job `leads.whatsapp-alert` sending a 4-variable template through the Graph API; recipients shared with the lead email (`leadAlertRecipients`). Tested against a simulated Cloud API; needs a real WhatsApp Business number, an approved template and a system-user token to go live.
- **Search demand (A6, Search Console):** `google_connections` (per brand, tokens encrypted, scheduler may list ids) and `search_queries`; OAuth web flow with `webmasters.readonly` and `include_granted_scopes` (GA4 will add `analytics.readonly` to the same connection); job `google.sync-search` daily at 05:00 UTC; `buildSearchDemand` (literal word matching, branded searches apart). Tested against a simulated Google; needs a Google Cloud OAuth client to go live.
- **GA4 import (A13):** `analytics.readonly` added to the Google connection by incremental consent (product-aware state: search → Prompts, analytics → Results); Admin API account summaries for property choice; Data API `runReport` (date × sessionSource × sessionMedium; sessions, keyEvents) into `ga4_traffic`, classified by `classifyGa4`; job `google.sync-ga4` daily at 05:30 UTC; `getGa4Comparison` (GA4 vs tracked visits per assistant).
- **Claude and Perplexity engines (ADR 0046):** `ClaudeAdapter` (official SDK, `claude-opus-5-5`, `web_search_20260209`, pause_turn resume, refusal fallbacks) and `PerplexityAdapter` (Sonar); registered when `ANTHROPIC_API_KEY` / `PERPLEXITY_API_KEY` are set. Tested against synthetic responses in the documented shapes; not yet against the live APIs.
- **Log drains (A8):** `log_drains` (token hashed, `app.drain_token_hash` context reads only the matching drain), `log_drain_batches` (kept requests as combined-log lines per hour, scheduler may list them), `log_imports.drain_id`; `POST /api/logs/drain/{token}` (Vercel, Cloudflare Logpush, generic JSON/NDJSON, gzip, `x-vercel-verify`); hourly `website.flush-log-drains` joins each finished hour into one import for `website.process-log`; 90-day retention. Tested with simulated pushes; not yet with a real Vercel or Cloudflare drain.
- Verified: typecheck and lint clean; 275 domain unit tests; 67 answer-engine unit tests; 249/249 integration tests on local Docker `agp_test` (adds follow-up 3, routing 3, WooCommerce 2, BI export 2, client reports 3, WhatsApp 3, Search Console 3, GA4 2, log drains 2); 264/264 in the latest run.

## 2. Verified on 2026-12-04

| Gate | Result |
| --- | --- |
| `pnpm typecheck` / `pnpm lint` / `pnpm build` | Pass (12 packages) |
| Unit tests | 364 passed (adds Meta mapping 5; results, assistant verification and instruction 7; lead sanitizing and tracker 4; ad copy and competitor-ad rules, milestone 36) |
| Integration + tenant isolation (Docker Postgres) | 234 passed (adds Meta 7. adds results 2, HubSpot lead push 4, website assistant 4. adds lead capture 4. adds competitor ads and ad creatives 6. adds organization export and deletion 4. adds billing 5 against a simulated Paddle: server-tagged checkout, events, sync on return, shared customer, forged organization ignored, owner-only, Enterprise overrides, price setup. adds webhooks 3 and idempotency 2: signed delivery, outbox rollback, retries to failure, auto-disable, scheduler cannot see endpoints, replay, conflict, concurrent duplicate, release on failure, expiry. adds public API 5: scoped keys through the domain services, cross-tenant refusal, revoked, expired, orphaned and malformed keys, and every MCP method and tool error. adds shopping 4, including answers that only echo a named product: products found in answers through the prompt-run path with placement, links and price accuracy; rescan after catalog changes; shopping prompts, permissions and tenant isolation. adds HubSpot 3: OAuth connect, paged sync and attribution, token refresh and revocation, forged or stale callbacks. Adds revenue 4: sessions and host checks; visits joined to CRM leads as direct/assisted/influenced with funnel, contribution and journeys; lookback change; late identify recompute; key context limited to one site; no raw emails stored. Adds the RLS coverage guard) |
| E2E (production build, one fresh worker) | **27 passed**, 2 opt-in live specs skipped. Includes the website assistant and lead capture on a simulated customer site, results by source, ad research and AI ad copy. Includes password reset by email, public pages, and export and delete through the UI. The public API spec also covers an idempotent POST replay over HTTP. |
| Live engines | **Gemini: working** (free tier). OpenAI: reached the API, 429 `credit_balance_exhausted`; runs fail cleanly without retry. |
| CI workflow | Not yet run (no Git remote) |

Database: `.env` points at Neon (project "ai aeo", Singapore, Postgres 18.7). All 38 migrations are applied to the `production` branch. The `test` branch is migrated automatically by the integration suite. Docker settings are in `.env.local-docker`.

## 3. Known limitations
- **OpenAI needs API credits** (platform.openai.com → Billing). Until then, every monitoring run adds one failed OpenAI run per prompt. Remove `OPENAI_API_KEY` from `.env` to stop that.
- **Gemini answers are model knowledge, not live web answers**, and carry no citations (ADR 0012). The Google project is on the free tier: enable billing before processing customer data.
- **Schedules run in UTC** with fixed 24h/7d intervals from the last dispatch (no time-of-day preference yet). Dispatch granularity is 10 minutes.
- **Budget check:** enforced at request time and before each provider call. Concurrent workers can overshoot the limit by at most the number of in-flight runs.
- **Content gaps are literal URL rules:** a page whose URL uses different words is not matched, and page content is not read. Prompt coverage uses keyword overlap, not meaning.
- **Page inventory comes from sitemaps only:** pages missing from sitemaps are not found (no link crawl yet), canonical URLs are not resolved, and `lastmod` is the site's own claim. The type comes from URL rules, so unusual URL schemes fall under "Other". Automatic refresh is optional (daily/weekly, UTC).
- **Prompt suggestions are model knowledge only:** no real query data yet (GSC, "People also ask"). English only. The branded-question filter is literal, so a misspelled brand name gets through to review.
- **Mention detection is literal** (names, aliases, domains). No indirect mentions yet (VIS-004).
- **Analyst** answers are not streamed (a job; the page refreshes), and there are no cross-brand questions. Non-numeric statements are checked for citation, not meaning.
- **Content Studio** publishes to WordPress only, with no images, categories or SEO-plugin fields. The editor is Markdown, not Tiptap. There is no research workspace, calendar, comments, sharing or experiments yet. Connecting a site needs `SECRETS_ENCRYPTION_KEY` on the web and worker processes.
- **FactCheck** non-numeric verdicts (features, company facts) are model judgements with verified attribution and are shown for a person to judge. There are no suggested corrections, source tracing or claim approval workflow yet.
- **Access-log analytics** understands only the combined log format, counts overlapping uploads twice (reported in the UI), and treats AI referrals as a lower bound (many AI apps send no referrer); crawlers without published ranges cannot be verified.
- **Battlecards** verify citations and numbers, not the meaning of non-numeric claims (a bullet can still overstate what it cites), and the brand's own strengths are missing until the brand's own product data is tracked.
- **Feature comparison** can pair loosely related features (e.g. "User profiles" with "user sessions"); groups cannot be corrected by hand yet, and the brand's own features are not included.
- **Competitor features** are the page's own phrases (marketing pages give marketing phrasing), there is no cross-competitor feature matrix yet (needs meaning-based matching), and integration pages may list SDKs as integrations.
- **Competitor discovery** is manual (no automatic scan yet). Name variants that differ in more than formatting count separately, and "likely competitor" is a model estimate.
- **Competitor pricing** sees only prices in the HTML (calculators and usage-based prices are not visible), reads the first 1,500 lines of a page, and handles USD, EUR and GBP. Plan names are matched literally, so a renamed plan shows as one removed and one added.
- **Competitor monitoring** reads HTML text only, so JavaScript-only pages show "No readable text". A header menu outside `nav`/`footer` is included. A changed price appears as one line removed and one added; structured prices come with the product graph. Daily checks run in UTC.
- **Topics:** when a group's prompts share no words, its automatic name falls back to one of the prompts. Loosely related prompts may stay ungrouped (average linkage is conservative). The 0.87 cut-off is calibrated for `gemini-embedding-001` only. Embedding usage is metered but not limited.
- **Sentiment is model-estimated:** the evidence is always the answer's own text, but the label is a model judgement, and the ≥ 90 % agreement evaluation set from the PRD is not built yet. Each analysis is one extra call against the monthly budget. Answers analyzed before a failure can be backfilled; answers where no evidence passed verification stay without sentiment.
- **Metrics are computed on read** from snapshots (fine at current volume). Rollup tables come when volume requires them.
- **Cost:** tokens and tool calls are metered; currency cost is not computed (no hard-coded prices).
- **Email** needs an SMTP provider in production. Until `AUTH_REQUIRE_EMAIL_VERIFICATION=on`, the email-match check on invitations relies on the link being kept private. Alerts are not emailed yet.
- **Earlier limits still apply:** auth rate limiting is per instance; local storage only (S3 comes with the larger AWS setup); no Terraform (single server per ADR 0036); slugs are immutable.
- **Account deletion** (a user, not an organization) is on request, not self-service.
- **Flaky test:** `integration/prompt-discovery.test.ts` › "never re-proposes reviewed suggestions" failed once in a full run on 2026-12-09 and passed in two isolated reruns. Not investigated yet.
- **Flaky test:** `integration/analyst.test.ts` › prompt-injection suite failed once in five full runs on 2026-12-04 and passed in every other run, including three isolated runs. Not investigated yet.

## 4. Next milestones
0. **Phase 16 next:** GA4 import (needs a Google Cloud OAuth client with Analytics read access); Perplexity and Claude engines (keys needed); Google AI Overviews via a licensed provider; WhatsApp lead alerts; WooCommerce, Salesforce and Zoho connectors; SSO and agency white-label.
1. **OpenAI live verification** once credits exist (replace the synthetic fixture with a real one).
2. **Email delivery** for alerts, invitations, password reset and verification once a provider is chosen (preferences are in place).
3. **A search-grounded engine whose terms allow monitoring** (e.g. Perplexity API; check its terms first) or a licensed data source.
4. **Page-level AI visibility (PGS-005/006):** connect citations to inventory pages, i.e. which of your pages AI answers cite. Needs a citation-capable engine (OpenAI credits or a licensed source); Gemini answers carry no citations.
5. **Sentiment evaluation set** (VIS-006 release gate: ≥ 90 % agreement on labelled answers) and sentiment trend over time.
6. **Content gaps per topic** and LLM-written rationales grounded in the rule output; better topic names.
7. **More discovery sources:** Google Search Console queries (customer-supplied, needs OAuth) and suggested competitors.

## 5. Operational notes
- Run locally: `pnpm dev` (web on **3100** plus workers). The workers must run for monitoring and crawler checks.
- Full e2e: start the workers with `ANSWER_ENGINE_FIXTURES=1`, then run `ANSWER_ENGINE_FIXTURES=1 E2E_FIXTURE_ENGINE=1 E2E_EXTERNAL=1 pnpm test:e2e`. Fixture answers are badged "Synthetic test data".
  - Blank `OPENAI_API_KEY` and `GOOGLE_API_KEY` for both the workers and the test command. Otherwise real engines run next to the fixture engine, and the visibility spec fails (seen 2026-12-08, when the OpenAI key had no credits).
  - Point `DATABASE_URL`/`DATABASE_APP_URL` (and the workers) at the local `agp_test` database. Otherwise e2e accounts land in the dev database, and remote round trips slow everything.
- Integration tests against a remote Neon `TEST_DATABASE_URL` take about 18 s per test, because every reset goes over the network, and many tests time out at 20 s. Use the local Docker `agp_test` (about 5 minutes for the whole suite).
- Fast integration tests: point the `TEST_*` variables at Docker (values in `.env.local-docker`).
- New tenant table → follow the checklist in [tenant-isolation.md](database/tenant-isolation.md#6-adding-a-tenant-owned-table-checklist).
- The memory on this machine is limited: avoid running build, dev server and Playwright at the same time.
- **Before every e2e run, make sure exactly one worker is running.** Stopping a background `npx tsx` leaves the node child alive, and stale workers process jobs with old code. Kill by command line (PowerShell `Get-CimInstance Win32_Process` filtered on the repo path), confirm the count is 0, then start one fresh worker.

## 6. Credentials needed from the user
| For | What |
| --- | --- |
| Live AI monitoring | OpenAI API credits; **billing on the Google project** before customer data; rotate both API keys (shared in chat) |
| Neon owner password | Rotation recommended (was visible during setup) |
| Invitations / password reset | Transactional email provider (SMTP), e.g. Resend or Brevo |
| CI | A GitHub repository |
| Email sending | The owner of statwide.com's Cloudflare account adds Resend's 3 DNS records (TXT `resend._domainkey`, CNAME `send`, CNAME `rsend`); then verify in Resend and set `AUTH_REQUIRE_EMAIL_VERIFICATION=on` |
| Legal pages | Business name and address |
| More engines | Perplexity and Anthropic API keys |
| Shopify orders | Existing stores reconnect to grant `read_orders` |
