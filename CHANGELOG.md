# Changelog

All notable changes are recorded here. Format based on Keep a Changelog.

## [Unreleased] — UI/UX redesign (2026-12-16)

- **App shell:** sidebar with the Statwide logo, organization switcher and a **brand switcher**; one brand's sections grouped by job (Monitor, Improve, Automate, Grow) replace the 15 horizontal brand tabs; workspace links below; collapsible, and a slide-over drawer on phones.
- **Brand header** with avatar, breadcrumb (group › section) and a link to the brand's site.
- **Workspace settings** in one frame with its own section list (Organization, Brands, Team, Usage, Alert preferences, Billing, API keys, Webhooks, Audit log); the sidebar keeps one "Workspace settings" link.
- **Home dashboard:** last 30 days per brand (answers, mention rate, AI visits, AI leads; revenue only for roles allowed to see it) and each brand's next step; a three-step start for new workspaces. `getAgencyOverview` gains an organization filter and active prompt counts.
- **Landing page** rebuilt: dark hero with a labelled product illustration, supported engines, how it works, feature grid, revenue attribution, trust, FAQ, final call to action. **Pricing** with a recommended plan, "included on every plan", comparison table and FAQ (plans differ only in volume). **Sign-in and sign-up** in a split layout.
- Design tokens: violet-indigo primary, brand gradient, motion utilities that respect reduced motion. Plan: [ux-redesign.md](docs/product/ux-redesign.md).
- Brand create, rename and delete now refresh the organization layout so the sidebar lists the brand at once.

## [Unreleased] — Gap closure, phase 17 (2026-12-11)

### Added

- **Multi-language tracking** (A7). Each prompt has a language as well as a country (33 languages).
  - The question is sent to the AI exactly as written; the language labels it.
  - Prompt suggestions are written in the chosen language (rationales stay in English).
  - Visibility › By market: mention rate, share of voice, position and leading competitor per country and language, shown once you track more than one market.
- **Store events from the tracking script** (C1.7), for online stores without Shopify or WooCommerce.
  - `agp.cart(value, currency)`, `agp.checkout(value, currency)` and `agp.purchase({ orderId, value, currency })`.
  - Results gains "Added to cart" and "Checkout" visit columns per source.
  - A purchase becomes an order credited to the visit it happened in, with the first visit kept. Each order id counts once, and a replay never changes its value.
  - When a store is connected, its own orders stay authoritative: a reported purchase then counts only as a conversion.
  - These orders are labelled as reported by the website, since no store verifies them.
- **Scheduled client reports and PDF** (A16).
  - Each client report link can be emailed weekly (Mondays) or monthly (1st), 06:00 UTC, to up to 10 client addresses.
  - The email is white-label: the agency's report name as sender, replies go to the person who made the link, and the product is never named. It carries the headline figures and the link.
  - "Download PDF" on the report page prints it with your colours (A4/Letter, no split rows), so any language renders.
  - Links created before this release can't be emailed (their token was never stored); create a new link.
- **Instant follow-up on WhatsApp** (C2.2). Next to the follow-up email, the brand can name an approved WhatsApp template (variables: first name, brand).
  - It goes only to leads who tick a checkbox named `whatsapp_opt_in` (or `agp.lead({ whatsappOptIn: true })`) and give a number with country code, as WhatsApp's rules require. No country is guessed.
  - Same limits as the email: one per number in 30 days, 200 per site a day, never to spam.
- **E-commerce chat** (C2.5). With a Shopify catalog synced, the website assistant shows up to three products matching the visitor's question, each with View and Add to cart (Shopify cart link to the first variant).
  - Products are chosen by code from the words of the question (title first, then description), so each one is explainable. Draft and unpublished products are never shown; out-of-stock ones get no cart link.
  - The matched products are evidence for the reply, so it may quote their prices; other numbers are still blocked.
  - Without an AI model or budget, the products are still shown.
  - Re-sync the catalog once so variant ids are stored.
- **Retarget AI-assistant visitors** (C2.6). Ads › Meta › "Create audience in Meta" builds a website custom audience: people who arrived from an AI assistant in the last 30 days, minus buyers.
  - Add `data-meta-retarget` to the tracking script tag. On visits from an AI assistant (same referrer and utm_source lists as Results) it fires `AIAssistantVisit` on the site's own Meta pixel. Never under Do Not Track or Global Privacy Control.
  - Buyers are excluded through the pixel's Purchase event. Needs the pixel id (Conversions API settings) and a linked ad account.
- **Salesforce and Zoho CRM** (C3.2), next to HubSpot on the Revenue page: read-only, synced on connect, daily at 04:00 UTC and on demand.
  - Salesforce: open leads, contacts and opportunities (through contact roles, primary first), in the org's default currency. OAuth with PKCE.
  - Zoho CRM: leads, contacts and deals with their contact, on the account's own data centre (only Zoho's accounts servers are trusted).
  - Open leads count as leads and contacts as qualified; won deals make customers. Emails are hashed with the site key and never stored. A lead source naming an AI assistant is kept as self-reported.
  - Needs app credentials on the server (`SALESFORCE_*`, `ZOHO_*`); the cards appear once they are set.
  - HubSpot connections now also sync daily.
- **Google Ads and LinkedIn Ads live** (C3.1, C3.4). Connect on the Ads tab and link an ad account. The last 28 days of campaign spend, clicks and conversions sync at once, every morning (03:45 UTC) and on demand, replacing report uploads for that account in the Ads tab, recommendations and Results.
  - Google Ads hides manager accounts and needs a developer token (Basic access) on the server. LinkedIn needs the Advertising API product; without refresh tokens, reconnect after 60 days.
  - Not built yet: uploading offline conversions to Google Ads.
- **Agency mode** (A17).
  - "All clients" (header link when you belong to several organizations): every brand across your organizations, weakest AI visibility first, with AI visits and leads where your role may see revenue.
  - **Report domain** (Settings › Organization): serve client report links on your own subdomain (CNAME to the app, then "Verify DNS"). The certificate is issued automatically. Only report pages are served there and only your links work; scheduled report emails use it (ADR 0048).

### Fixed

- Brand and competitor names are now found in Japanese, Chinese and Thai answers, which put no spaces between words ("Acmeは…" was missed before).

## [Unreleased] — Sales and conversion, phase 1 (2026-12-09)

### Added

- **Store orders from AI assistants** (ADR 0045). Connect Shopify and Results shows orders and revenue per source, e.g. "ChatGPT: 42 orders, INR 63,000", with cost per order where ad spend is known.
  - Sources come from Shopify's own customer journey, so no extra script is needed.
  - Syncs on demand and daily; covers the last 60 days.
  - No customer data is stored.
- **Conversion screen** (Revenue › Conversion): one funnel per AI assistant. The four steps are mentioned in AI answers → visits → leads and orders → revenue.
  - Ads inside assistants are shown in their own columns.
  - Visibility and outcomes are shown side by side, never combined into an estimate.
- **Book a meeting from the website assistant.** Set an https booking link (Calendly, Google appointments) on Revenue › Assistant.
  - When the assistant hands a visitor to sales, the chat shows a Book a meeting button.
  - Each click is recorded as the conversion `meeting_booking`.
- **ChatGPT Ads spend by report import.** On the Ads tab, add a ChatGPT Ads account and upload its daily campaign report.
  - The spend joins the ChatGPT Ads row in Results, so cost per lead and cost per order appear.
  - OpenAI has no public ads API yet, so the report file is the source.
- **Lead score** (lead-score-v1): every lead shows hot, warm or cold with a 0-100 score. Hover to see the reasons.
  - Signals: came from an AI assistant, work email, company, phone, detailed message, and asking from a pricing, demo or contact page.
  - Computed on read; nothing is stored or sent.
- **Slack alerts:** a webhook endpoint can use the Slack format with a Slack incoming-webhook URL.
  - Alerts arrive as Slack messages with a link back, e.g. new leads, brand dropped from an answer, competitor changes.
  - Text from visitors is escaped, so it cannot mention @channel or inject links.
- **Weekly report** (Mondays 03:00 UTC).
  - Members with revenue access get an email per organization: for each brand, the AI mention rate and the visits, leads, orders and revenue from AI assistants over the last 7 days.
  - Everyone gets an in-app alert, which also goes to webhooks and Slack, without revenue figures.
  - Switch it off in alert preferences. It runs for organizations with monitoring or a connected store.
- **Uptime monitoring:** a GitHub Actions check runs every 10 minutes.
  - It checks the health endpoint, a TLS certificate with at least 14 days left, and the public pages.
  - A failed run emails the repository's watchers.
- **Email through Resend in production:** SMTP over TLS with a sending-only API key, from `no-reply@statwide.com`, for password reset, verification, invitations, lead alerts and weekly reports.
  - Sending starts once the domain's DNS records are verified.
- **Landing pages for AI visitors** (Revenue › Conversion): the top 20 pages AI assistants send people to.
  - For each page: AI visits, leads, orders, revenue and conversion rate.
  - Leads and orders count toward the landing page of the visit that produced them.
- **Instant follow-up email to new leads** (Revenue › Leads). The brand writes the subject and message; each new website lead gets it within a minute, from the brand's name, with replies going to the brand's inbox.
  - `{first_name}` is filled only from a plain first name, so a form cannot put links into the email; the booking link (Assistant tab) is added as a button.
  - Anti-abuse: off by default, one automatic email per address every 30 days, none for spam leads, at most 200 per site a day.
- **Lead routing** (Revenue › Leads): new website leads go round-robin to chosen salespeople.
  - The owner alone gets the lead email; leads show an Owner column, can be reassigned, and filter by My leads or Unassigned.
  - Only members who can see revenue can own leads; anyone who loses access is skipped.
- **WooCommerce store orders** (Revenue › Results › Connect WooCommerce orders): the same AI-attributed orders and revenue as Shopify, for WordPress sites with WooCommerce.
  - Reuses the site's WordPress connection (its user must be an Administrator or Shop manager); no new credentials.
  - Sources come from WooCommerce's own order attribution (8.5+). Syncs on demand and daily; last 60 days; unpaid orders skipped, refunds and cancellations excluded.
- **BI export** (Revenue › Results): daily CSV datasets for Looker Studio, Power BI and Google Sheets.
  - **Results**: visits, leads, orders and revenue per day, channel and AI assistant. **Visibility**: AI answers collected and brand mentions per day and engine.
  - Download in the app, or connect live at `/api/v1/export/{results|visibility}?brand=…&days=…` with an API key carrying the new `export:read` scope. Only an export-only key may be put in the URL (for Sheets IMPORTDATA).
- **White-label client report links** (Brand › Settings; branding in Settings › Organization): agencies share a read-only page of a brand's AI visibility for the last 30 days, under their own name, colour and logo, with no login.
  - Optional AI visits, leads, orders and revenue. Never shows AI answers, prompts, contacts or settings; not indexed; no referrer.
  - Links can expire, are revocable, record when they were last viewed, and stop working when their creator leaves or loses access. Only a hash of the link is stored. Admins and owners only (`report:share`).
- **WhatsApp lead alerts** (Settings › Alerts): a WhatsApp message the moment a lead arrives, through the organization's own WhatsApp Business (Cloud API) number and an approved template.
  - Goes to the same people as the lead email (the owner only when routing is on), to members who added their own number.
  - Only brand, source, first name and page are sent; email and phone stay in the app. The access token is stored encrypted; a refused token is shown on the settings page.
- **Search demand from Google Search Console** (Prompts): connect the brand's Google account (read-only) and see, for each tracked prompt, the Google impressions and clicks of matching searches, plus the top searches no prompt covers yet.
  - Matching is literal: every distinctive word of the search appears in the prompt. Searches naming the brand are counted separately. These are the site's own impressions, not market volume.
  - Top 5,000 queries of the last settled 28 days; on demand and daily. Tokens encrypted; a revoked token asks to reconnect. Needs `GOOGLE_OAUTH_CLIENT_ID` and `GOOGLE_OAUTH_CLIENT_SECRET` on the server.
- **Google Analytics 4 import** (Revenue › Results): connect GA4 on the same Google connection (read-only, incremental consent) and see GA4 sessions and key events from each AI assistant next to the visits our script tracked on the same days.
  - GA4 session source and medium are classified with the same channel rules (e.g. chatgpt.com / referral = ChatGPT, chatgpt.com / cpc = ChatGPT Ads). Last 28 days; on demand and daily. The two measurements are shown side by side, never merged.
- **Claude and Perplexity answer engines** (ADR 0046): prompts are monitored on Claude (with web search) and Perplexity Sonar as soon as their API keys are set, with citations, search queries and the model that answered.
- **Live AI crawler data through log drains** (Website): create a secret drain URL and let Vercel log drains, Cloudflare Logpush (HTTP) or any JSON source push request logs continuously, instead of uploading files.
  - Only AI crawler requests and AI-referred visits are kept; everything else, including other visitors' IP addresses, is discarded on arrival.
  - Every finished hour runs through the same pipeline as uploads (IP verification against published ranges, then the raw lines are deleted); aggregates are kept 90 days. Gzip bodies and Vercel's verification header are supported; at most 5 drains per brand and 20 MB of kept requests per drain and hour.
- **ChatGPT Ads (and other assistant ads) as their own source.** Ad clicks inside an AI assistant are no longer counted as organic AI traffic (channel rules v2).

### Changed

- Production database moved from Neon to Postgres on the application server (ADR 0047) after Neon's free quota stopped the site. Daily backups; the old Neon data can be imported once Neon accepts connections again.

- Deploys run on the server, detached from the SSH session, and are followed with short retried connections: a dropped home connection no longer interrupts a build. Migrations retry while the database wakes; only one rollout runs at a time; build cache is pruned.

- Shopify now also requests `read_orders`. It is optional: stores without it still connect, and the order sync asks them to reconnect.

## [Unreleased] — Renamed to Statwide (2026-12-08)

### Changed

- **The product is now called Statwide** (ADR 0044, replacing Acknowleg from ADR 0037). This covers every user-visible name, the `@statwide/*` package scope, the `StatwideBot` crawler identity, the organization export format, the MCP server name and the Meta event source. Internal `agp_` identifiers are unchanged.
- **Legal pages read business details at request time.** Terms, privacy, refunds and contact are no longer prerendered during the Docker build, which has no server settings. Before, they always showed "Business details not configured" in production.
- **Deploy script fix:** `deploy.sh` runs the migrate container with `-T </dev/null`. Before, `docker compose run` read the rest of the remote script from standard input, so web, worker and Caddy were never started after migrating.
- **Production server setup:** the backup tag is now `backup=agp-daily`, so the daily snapshot rule never matches another product's disks in a shared AWS account.

## [Unreleased] — Launch readiness (2026-12-04)

### Added

- **Meta ads connection** (ADR 0043), under Ads › Connect Meta. Each part is off until an admin turns it on:
  - **Spend sync:** daily campaign spend, clicks and conversions, so Results shows live cost per lead.
  - **Budget changes:** approved changes are applied to Meta campaigns.
  - **Conversions API:** lead, qualified and won events go to your pixel, with hashed contact data only.
  - **Lead Ads:** Facebook and Instagram lead forms arrive in Leads.
  - **Audience:** a custom audience of AI-sourced leads.
  - Going live needs your Meta app approved in Meta App Review.
- **HubSpot lead push verified live** with the AGP CRM test account (a test contact was created by email).

- **Results by source** (ADR 0040), under Revenue › Results: for each AI assistant, ad platform and other channel, the visits, leads, qualified and won leads, ad spend, cost per lead and cost per won lead. Costs are never converted between currencies.
- **Send leads to HubSpot** (ADR 0041): new website leads can be created or updated as HubSpot contacts. Existing details are never blanked, and each lead shows its HubSpot status. This needs HubSpot reconnected with contact access.
- **Website AI assistant** (ADR 0042), under Revenue › Assistant:
  - A chat on your site, switched on by an admin and enabled with `data-assistant` on the script tag.
  - It answers only from your verified facts. Numbers not in those facts and links are blocked by code.
  - When it can't answer, it asks for the visitor's email, which arrives in Leads linked to the conversation.
  - Each reply uses one AI call from your plan.

- **Lead capture** (ADR 0039), under Revenue › Leads:
  - Add `data-lead-form` to any form on your website, or call `agp.lead({...})`, and each submission arrives as a lead. The form keeps working as before.
  - Each lead is labelled **from an AI assistant** (the visit came from ChatGPT, Gemini, Perplexity and so on), **AI-assisted** (an earlier visit did) or **no AI seen**.
  - New leads raise an in-app alert, a webhook event and a sales email to members with revenue access.
  - You can set a status (new, contacted, qualified, won, lost, spam), filter, download a CSV, and delete leads for privacy requests.
  - Password, payment and ID-number fields are never read, and spam is filtered with a hidden trap, rate limits and allowed-host checks.

- **Competitor ad research** (ADV-08, ADR 0038), under Ads › Competitor ads:
  - a daily sync from the Meta Ad Library API, which covers commercial ads delivered in the EU and UK (needs `META_AD_LIBRARY_ACCESS_TOKEN`);
  - manual capture with a screenshot, for any market;
  - links to the Meta, Google and LinkedIn ad libraries;
  - rule-based insights: active ads, ads new in the last 7 or 30 days, ads running 30+ days, and landing domains;
  - a new alert, `competitor.ads_new`.
- **AI ad copy** (ADV-07, ADR 0038), under Ads › AI ad copy:
  - draft-only copy for Meta, Google Search responsive search ads (RSA) and LinkedIn;
  - written from FactCheck claims, the brand description and the landing page;
  - the code checks character limits, unsupported numbers, risky wording, and copying of competitor ads;
  - approval needs `ads:approve`, and approved copy exports to CSV (Google Ads Editor columns for responsive search ads).
- New settings: `META_AD_LIBRARY_ACCESS_TOKEN`, `META_GRAPH_VERSION`, `GEMINI_ADS_MODEL`.

- **Password reset and email verification** by email, and **invitation emails**. Any SMTP provider works (`SMTP_URL`, `EMAIL_FROM`). Set `AUTH_REQUIRE_EMAIL_VERIFICATION=on` to require a confirmed address before sign-in.
- **Public website pages:** home, pricing, terms of service, privacy policy, refund policy and contact. Business details come from settings. The legal texts are drafts that need legal review.
- **Export and delete an organization** (owners, Organization settings): a JSON download of all its data without credentials, and permanent deletion after typing its name. Deletion is blocked while a paid plan is active.
- **Production deployment files** (ADR 0036): one Docker image for the web app and workers, Docker Compose with automatic HTTPS (Caddy), and AWS provisioning and deploy scripts for a single server in Sydney.

### Security

- Production responses now carry a content security policy, frame protection and other browser security headers.
- Vulnerable transitive dependencies of the Prisma CLI are pinned to patched versions; the audit is clean.
- See `docs/security/security-review-2026-12.md`.

### Changed

- The product is now called **Acknowleg** (ADR 0037); the packages are `@acknowleg/*`.
- Signed-out visitors now see the product home page instead of being sent to sign-in.
- The crawler's robots.txt token is now `AcknowlegBot` (previously `AIGrowthPlatformBot`), and the CMS publishing client sends `Acknowleg/0.1`.

## Public API and MCP (2026-12-04)

### Added

- **Billing** (Organization → Billing, owners only, ADR 0034, ADR 0035): Free, Starter ($99/mo) and Growth ($399/mo) plans in USD.
  - Payment runs through **Paddle**, a merchant of record: Paddle handles payment, invoices and worldwide sales tax and VAT, and works for Indian businesses (Stripe is invite-only in India).
  - Checkout opens as Paddle's overlay; the customer portal is Paddle's.
  - Plans update from signed Paddle webhooks, or on return from checkout. Verified with a sandbox purchase.
  - Limits come from the plan, with operator overrides for Enterprise.

- **Webhooks** (Organization → Webhooks, ADR 0033):
  - Every in-app alert is also sent as a signed event (`agp-signature`, HMAC-SHA256) to your HTTPS endpoints.
  - Written in the same transaction as the event, retried for about two days, and endpoints are switched off after 50 failures in a row.
  - Also: test events, pause, secret rotation, delivery log.
- **Idempotency keys:** a POST with `Idempotency-Key` runs once. Retries replay the stored response, and concurrent duplicates are refused.

- **API keys** (Organization → API keys, ADR 0032):
  - Each key acts as the member who created it, limited to its scopes, and is shown once (only a hash is stored). Keys can be revoked, set to expire, and stop working when the creator leaves.
  - Scopes are enforced by the same permission check as the app.
- **REST API** `/api/v1` for brands, visibility, prompts, runs, shopping and revenue, using Bearer keys or the session.
  - Per-key rate limits with `RateLimit-*` headers.
  - OpenAPI 3.1 description at `/api/v1/openapi.json`.
- **MCP server** at `/api/mcp` (Streamable HTTP) with 7 tools over the same domain services, so AI assistants can query visibility, shopping and revenue, add prompts or start runs within the key's scopes.

## Shopping visibility (2026-12-04)

### Added

- **Shopping tab** (ADR 0031): which catalog products appear in AI answers, per product and engine.
  - It also shows whether each answer links the product's page, its position, and whether the stated price matches the catalog. Wrong prices are listed with the sentence.
- **Listing health with fixes:** not on the online store, no price, no or thin description, generic titles, wrong prices in answers.
- **Shopping prompts:** buyer questions built from chosen products with fixed templates, tracked like any prompt.
- Products are matched automatically after each answer and re-scanned after each catalog sync or on request.

### Fixed (found in the first live run)

- An answer that only repeated a product named in the question, or said it could not find it, was counted as the product appearing. Rules `products-v2` keep these apart ("known when asked").

## Revenue attribution (2026-12-04)

### Added

- **Revenue tab** (ADR 0030):
  - A first-party tracking script (`/t.js`, site key, allowed hosts; honours Global Privacy Control and Do Not Track) and a collect endpoint (`/api/t`).
  - Visits are classified by channel, with AI assistants identified by referrer or `utm_source` (rules `channels-v1`).
- **CRM imports:** contact and deal CSV exports from HubSpot, Salesforce or Pipedrive. Emails are hashed with a per-site salt and never stored.
- **Attribution model `ai-touch-v1`:** each lead is labelled direct, assisted or influenced, with lookback and evidence.
  - The funnel runs from leads through qualified, pipeline and won to revenue, per class and per currency. There is no blended AI total.
  - Also new: AI traffic by assistant and landing page, contribution by page and assistant, and a buyer journey per attributed deal.
- **Permissions:** `revenue:read` (members) and `revenue:manage` (admins).
- **Isolation guard:** a test asserts that every table with `organization_id` has RLS enabled and forced.
- **HubSpot connection:**
  - "Connect HubSpot" through HubSpot's approval screen, read-only.
  - Contacts and deals sync automatically. Tokens are encrypted and refreshed every 30 minutes; a revoked token asks to reconnect.
  - Verified with a real HubSpot test account: a ChatGPT visit, then a HubSpot lead, then a won deal, shown as Direct revenue.

## Shopify (2026-12-02)

### Added

- **Shopify** as a publishing destination (ADR 0029): "Connect Shopify store" through Shopify's OAuth approval. The token is encrypted per organization, and the install is verified by HMAC, a signed state cookie, the shop and the member.
  - Approved content publishes as blog articles: draft, live or scheduled. Republishing updates the same article, and a deleted article is recreated.
- **Product catalog sync** from Shopify (up to 5,000 products: prices, status, URLs, descriptions), for shopping visibility.
- **Shopify webhooks:** uninstall forgets the token and shop redaction erases the catalog. Signatures are verified, and the work runs in a database context limited to that one shop.
- Publishing now goes through a common publisher interface (WordPress, Shopify), with remote ids stored as text.

### Fixed (2026-12-04, found on a real store)

- **Shopify tokens:** Shopify rejects non-expiring tokens, so the app now requests expiring offline tokens. Each is refreshed before its hour is up, under a row lock, rotating the refresh token. A revoked token marks the store for reconnection.
- **Error detail:** Shopify install failures are now logged with Shopify's own error text.
- **Publish history wording:** it now reads "Hidden draft" and "View on site" instead of WordPress-only labels.

## Advertising (2026-12-02)

### Added

- **Ads** brand tab (Phase 11; ADR 0028):
  - Import campaign reports exported from Google Ads, Meta Ads Manager or LinkedIn Campaign Manager. Newer exports replace restated days.
  - Per-campaign impressions, clicks, cost, conversions, value, plus CTR, CPC, CPM, CPA and ROAS, with the dates and source file shown.
  - Rule-based recommendations (`ads-rules-v1`), and an alert when an import has high-priority ones.
- **Budget changes:** proposed by members, approved by an admin or owner (not the proposer), executed at most once through a platform connector, and audited.
  - Without API credentials, approved changes end "blocked" with exactly what is needed.
- Permissions `ads:write` (members) and `ads:approve` (admins, owners).

### Changed

- Scaling is never recommended for a campaign whose CPA is rising, even if it is still below the account average (a contradiction found by the unit test).

## Sheets and skills (2026-12-02)

### Added

- **Sheets** brand tab (Phase 10; ADR 0027): tables of pasted CSV/TSV rows with AI columns computed per row.
  - A cost estimate is shown before each run, and rows are processed in batches of 25 (5 at a time).
  - Each cell has its own status, error and provenance; a failed row does not stop the others.
  - Re-runs compute only new, changed or failed rows, and runs halt at the monthly AI budget.
  - Templates, status and text filters, and filtered CSV/JSON export (formula-safe).
- **Skills** (org Library): versioned instruction sets (writing guidelines, standards, procedures) attached to AI columns; each cell records the skill version it used. A platform library provides editable copies.
- Permissions `sheet:write`, `skill:write` (members).

## Agent workflows (2026-12-02)

### Added

- **Agents** brand tab (Phase 9; ADRs 0026): versioned workflows built from allowlisted steps.
  - Steps: read data, find opportunities, AI summary, condition, approval, notify, create project, publish approved content.
  - Created from templates and edited as validated JSON with a readable flow view.
  - Runs are manual or scheduled (daily/weekly), act as a member whose permissions are re-checked before each step, and are limited in steps, AI calls and active time.
- **Runtime:** a Postgres state machine advanced one checkpointed step per job.
  - Pause, resume, cancel and retry; approval steps wait for an approver (not the run's principal unless owner), and rejection ends the run.
  - Side-effect steps are never re-executed automatically after a crash.
  - Full step history with input, output, duration and AI calls.
- **Validation:** unknown tools and node types, loops, missing steps and publishing without an approval step are rejected.
- Permissions `agent:write`, `agent:run` (members) and `agent:approve` (admins, owners).

### Fixed

- Resuming a paused run reused the idempotency key of the step job consumed during the pause and never continued (found by the integration test).
- End-to-end tests also called real Gemini whenever `GOOGLE_API_KEY` was set, making them flaky and costly. The new `ANSWER_ENGINES` allowlist (e.g. `fixture`) keeps only the listed engines.

## AI Marketing Analyst (2026-12-02)

### Added

- **Analyst** brand tab (Phase 8; ADR 0025): ask questions about your own data.
  - The model plans calls to nine read-only tools, which run with your permissions on the conversation's brand.
  - It then writes an answer whose paragraphs and next steps cite the results. Code removes uncited statements, numbers not in the cited results, and all links.
  - Every tool result behind an answer is shown, and "Create project" turns a suggested step into a project.
  - Conversations are private to the member (row-level security on the user), support follow-ups, and are metered (up to 3 model calls per question).
- **Prompt-injection suite:** compromised plans and answers are neutralized, a live Gemini check against injected data passed, and the saved response is a regression fixture.
- Permission `analyst:use` (members).

## Opportunities and projects (2026-12-02)

### Added

- **Opportunities** brand tab (Phase 8; ADR 0024): rule-based detectors with documented thresholds and scores.
  - Covers visibility decline, competitor gain, citation loss, publishers, buying questions, missing comparison pages, content gaps, FactCheck issues, old claims, and blocked answer/search crawlers.
  - Each opportunity carries evidence links, and they are deduplicated across runs.
  - Dismiss, snooze, reopen; auto-resolve when no longer detected.
  - Detection runs daily for monitored brands, and alerts on high scores.
- **Projects** brand tab:
  - objective, owner and due date;
  - tasks with assignees, due dates and status;
  - comments and an activity feed;
  - converting an opportunity creates a project with its suggestion as the first task, and tracks its metric.
- **Results:** tracked metrics with a baseline measured when tracking starts, and the current value from the same definition and window; the change is shown only with enough answers.
- Permission `project:write` (members).

## Content Studio (2026-12-02)

### Added

- **Content** brand tab (Phase 7; ADR 0023):
  - briefs (type, target prompts, questions, outline, audience, competitor);
  - AI drafts written only from the brand's claims and, for comparisons, measured competitor evidence, with every factual block citing evidence;
  - a Markdown editor with a safe preview and immutable versions (save, restore);
  - rule-based optimization checks (`content-score-v1`);
  - flags for numbers that no evidence contains.
- Review and approval: another member approves (owners may self-approve, audited), and editing reopens the document.
- WordPress publishing:
  - application passwords stored encrypted (`SECRETS_ENCRYPTION_KEY`) and verified by the worker;
  - publish as a draft, live, or scheduled;
  - one post per document, updated on republish and recovered after a lost response;
  - rollback by republishing an earlier version, publication history with post links, and alerts on failure.
- Permissions `content:write` (members), and `content:approve`, `content:publish` and `integration:manage` (admins and owners).
- `safeFetch` supports POST with headers, and exact dev-only private origins.
- `pnpm cms:up` starts a local WordPress test site.

### Fixed

- Numbers inside names ("B2B", "GPT4") are no longer treated as figures by the battlecard, FactCheck and content verifiers.

## FactCheck (2026-12-01)

### Added

- **Facts** brand tab (Phase 6; ADR 0022): a claim registry (type, text, source URL, verification date; retire or delete) and FactCheck issues.
- Answers that mention the brand are checked against active claims during monitoring; "Check recent answers" backfills.
- The model cites answer segments and claim ids. Code keeps a judgement only if it is about the brand and, for prices, states a different price or kind of price.
- One deduplicated, prioritized issue per wrong statement, with occurrences, the answer's own words next to the claim, a link to the answer, resolve/dismiss/reopen, and an alert (a resolved issue reopens when the statement returns).
- `ClaimChecker` contract with Gemini and fixture implementations; job `factcheck.check-answers`; tables `brand_claims`, `claim_checks`, `claim_findings`, `fact_issues` (RLS).

### Fixed

- Section attribution (shared with sentiment) is no longer misled by passing mentions of other companies inside a section; a passage naming only another company is never credited to the brand.
- The answer segmenter splits sentences that end in a number ("It costs $59.") while keeping numbered headings ("### 1. Acme") whole; sentiment-v3 and entities-v3 versions reflect the change.

## AI crawler and AI referral analytics (2026-12-01)

### Added

- **Access-log upload** on the Website tab (CRW-010; ADR 0021): Apache/nginx combined format, plain or gzip, up to 10 MB. Streamed with a 300 MB decompressed cap; the file is deleted after processing and only aggregates are kept (no IP addresses, query strings stripped).
- **AI crawler activity** (CRW-001/003/006): requests per crawler, error counts and most-read pages.
- **Crawler verification** (CRW-002) against the published IP ranges of OpenAI, Google, Perplexity and Microsoft: verified, likely spoofed, or not verifiable.
- **AI-referred visits** (CRW-011) by assistant (ChatGPT, Perplexity, Gemini, Copilot, Claude and more) and landing page.
- Overlapping uploads are reported; deleting an upload deletes its counts. Job `website.process-log`; tables `log_imports`, `crawler_days`, `crawler_paths`, `ai_referrals` (RLS).

### Fixed

- Battlecard link moved to its own column in the competitor table (it broke exact-name lookups).
- Local storage: a relative `STORAGE_LOCAL_DIR` now resolves against the monorepo root, so the web app and the workers share one folder (uploads written by web were invisible to workers).

## Competitor battlecards (2026-12-01)

### Added

- **Battlecards** per competitor (DIF-05; ADR 0020), linked from the competitor list. Code builds a numbered evidence pack from stored data: visibility, prompts they win, how answers describe them, plans and prices, integrations, shared and unique capabilities, and recent changes. Gemini writes section bullets citing that evidence.
- Every bullet is verified: unknown citations removed, bullets without a valid citation or with a number not found in the cited evidence dropped, length and per-section caps. The evidence is shown with source links, and drop counts are shown.
- With fewer than 3 facts, no model call is made and the card says what to collect first.
- `BattlecardWriter` contract with Gemini and fixture implementations; job `competitors.battlecard`; `battlecards` table (RLS, insert-only history).

## Feature comparison (2026-12-01)

### Added

- **Feature comparison** on the Competitors tab (CMP-G09; ADR 0019): competitors' verified features grouped by meaning (Gemini embeddings, deterministic grouping, cut-off 0.88). Shared capabilities form a matrix with each competitor's own wording; single-competitor features are listed separately. No AI-written text.
- Job `competitors.group-features`; feature embeddings cached and metered; tables `feature_embeddings`, `feature_groups`, `feature_group_members` (RLS).

### Fixed

- Feature comparison writes groups in two bulk inserts (one query per group exceeded the transaction timeout on real data).
- One over-long name no longer invalidates a whole pricing, entity or feature response; verification drops just that item.

## Competitor features and integrations (2026-12-01)

### Added

- **Features and integrations** from watched features and integrations pages (CMP-009/010, CMP-G05; ADR 0018). The model cites line numbers; each item is kept only if its name is on that line. Read after every new snapshot, with a "Read features" retry.
- **Integration matrix** across competitors by literal name, with only competitors whose page was read shown as columns.
- Added/removed feature and integration changes with a "competitor adds or removes a feature or integration" alert.
- `PageFactExtractor` contract with Gemini and fixture implementations; job `competitors.extract-facts`; tables `fact_extractions`, `page_facts`, `fact_changes` (RLS).

### Changed

- Pricing and facts share one metered model-call helper.

## Competitor discovery (2026-12-01)

### Added

- **Suggested competitors** on the Competitors tab (CMP-001; ADR 0017): "Scan N answers" reads stored AI answers for software companies they name. Each name is verified word for word in a cited answer segment; tracked companies, aliases and domains are excluded.
- Ranked by measured answer counts over the last 30 days. Likely competitors (an AI estimate of whether the answer presents them as alternatives) are listed first, other tools are collapsed. Each suggestion quotes its evidence and links to the answer.
- Track (creates the competitor) or Dismiss (hidden for good). Each answer is scanned once and metered; failed scans are retried.
- `EntityExtractor` contract with Gemini and fixture implementations; job `competitors.discover`; tables `answer_entity_scans`, `answer_entities`, `competitor_suggestions` (RLS).

## Competitor pricing (2026-12-01)

### Added

- **Competitor pricing** (CMP-008, CMP-G04; ADR 0016): plans and prices are read from every new snapshot of a watched pricing page. The model may only cite page lines; the verbatim price line is parsed by rules (amount, currency, period, per-unit; free, custom, or not stated), with evidence line numbers kept.
- Plan-level changes (plan added, removed, price changed), compared on what is stated rather than the wording, with a "competitor changes a plan or price" alert. A page that suddenly shows no plans is not reported as every plan removed.
- "Competitor pricing" card on the Competitors tab; a "Read pricing" retry after a failure (job `competitors.extract-pricing`).
- `PricingExtractor` contract with Gemini and fixture implementations; tables `pricing_extractions`, `pricing_plans`, `pricing_changes` (RLS).

## Competitor page monitoring (2026-12-01)

### Added

- **Watched pages** on the Competitors tab (CMP-007/018; ADR 0015): add a competitor URL on its own domain and mark it as pricing, features, changelog, integrations, landing or other. It is read daily, and "Check now" queues an immediate check. robots.txt is respected, and a 5xx or unreachable robots.txt means the page is not fetched.
- Text snapshots are stored when the readable text changes; added and removed lines are recorded as a change with before/after evidence.
- "Competitor changes" feed and a change detail page.
- New alert kind "A watched competitor page changes" (members can opt out).
- Jobs `competitors.check-page` and cron `competitors.dispatch-page-checks`; tables `competitor_pages`, `competitor_page_snapshots`, `competitor_page_changes` (RLS; evidence is insert-only).

## Prompt topics (2026-12-01)

### Added

- **Topics** on the Prompts tab (PRM-008; ADR 0014): "Group prompts into topics" embeds prompts (Gemini `gemini-embedding-001`, cached per prompt) and groups similar ones deterministically. Topics are named after the words their prompts share and labelled "Auto-named".
- Rename, merge, and move a prompt to another topic, a new topic, no topic, or back to automatic. Human choices are kept when prompts are regrouped.
- "Visibility by topic" on the visibility dashboard, weakest topics first.
- Job `prompts.cluster-topics`; `TextEmbedder` contract with Gemini and fixture implementations; `embedding.texts` usage meter.
- `prompt_topics` and `prompt_embeddings` tables (RLS); prompts gain `topic_id` and `topic_pinned`.

### Changed

- Shared `SelectForm` and `InlineTextForm` client components.

## Sentiment (2026-12-01)

### Added

- **Sentiment per company per answer** (model-estimated; ADR 0013): positive / neutral / negative / mixed. Evidence is cited as numbered segments of the answer, so it is always the answer's own text. Descriptor phrases are verified against the answer.
- Runs inside monitoring and never fails a run. The "Analyze N earlier answers" button queues the backfill job `visibility.analyze-sentiment`. Each analysis counts against the monthly answer-engine budget; raw responses are stored and reused on retry.
- "How AI describes {brand}" dashboard card (counts per company, phrases used about the brand, negative or mixed portrayals) and a Sentiment card on the answer evidence page.
- `SentimentAnalyzer` contract with Gemini (structured output, temperature 0) and fixture implementations; `answer_sentiments` table (RLS, insert-only).

### Fixed

- The visibility dashboard could stop auto-refreshing while a run still showed "running".
- The inventory e2e test no longer leaves a weekly refresh enabled in the shared database.

## Scheduled inventory refresh (2026-12-01)

### Added

- **Automatic refresh** (off / daily / weekly) for the page inventory on the Website tab, showing next and last run. The first run is immediate only when no inventory exists yet.
- Worker cron `website.dispatch-inventories`: the scheduler context reads due rows only; each one is claimed in its own tenant and queued idempotently, with an audit row marked `source: schedule`.
- `inventory_schedules` table (RLS plus scheduler-context read).

### Changed

- The schedule selector is a shared component (`ScheduleForm` with a `label`).

## Content gaps (2026-12-01)

### Added

- **Content gaps** card at the top of the Website tab, computed on read (no new table) from the latest page inventory, competitors, tracked prompts and the last 30 days of answers. Three rules, each explained in plain language with the measured numbers:
  - **Competitor without a comparison or alternatives page.** Ranked high when that competitor is mentioned in more answers than the brand.
  - **No pricing page, customer stories or integration pages.** A type counts as present if any URL is of that type or contains its key word, e.g. integrations under docs.
  - **Weak prompts with no matching page.** These are prompts where the brand is in under 50% of answers and no URL contains their key terms. They are high priority when the brand is never mentioned.
- The card states its method and limits: literal URL matching, so pages whose URLs use other words can be missed.

## Website page inventory (2026-12-01)

### Added

- **Website** brand tab with a page inventory. The worker job `website.page-inventory` finds sitemaps (robots.txt `Sitemap:` lines, else `/sitemap.xml`), follows on-site sitemap indexes and reads gzip sitemaps. Only sitemap files are fetched, never pages, all through the SSRF-safe fetcher.
- Hard limits: 25 sitemap files and 5,000 pages per run. Truncation, off-site URLs, files that failed and the `/sitemap.xml` fallback are all reported.
- URL-based page types (homepage, pricing, comparison, alternatives, product, solutions, integrations, customer stories, blog, docs, resources, changelog, company, legal, other), labelled "from URL", with filters and counts.
- New and removed pages are tracked across runs. A run that finds no readable sitemap fails and keeps the previous inventory visible instead of showing an empty site.
- `website_pages` table (RLS, bulk upsert).

### Changed

- The AI crawler access check moved from brand Settings to the Website tab.

## Prompt discovery (2026-12-01)

### Added

- Suggested prompts on the Prompts tab: describe what you sell, and an AI model proposes up to 10 unbranded buyer questions (category, problem, use case, comparison, alternatives), each with a rationale. Each suggestion is reviewed: Add prompt (same limits and audit as manual prompts) or Dismiss.
- Suggestions are labelled with the model that produced them and are never presented as search volume or demand.
- Job `prompts.discover`: budget check, raw response stored (reused on retry), usage metered, then filtered. Suggestions that name the brand, duplicate a tracked prompt or repeat an earlier suggestion are dropped and counted.
- `PromptSuggester` contract in `@acknowleg/answer-engines` with a Gemini implementation (structured JSON output, no search grounding) and a fixture implementation for tests.
- `prompt_suggestions` table (RLS; no DELETE, so dismissed suggestions are never proposed again).

### Changed

- The Gemini adapter and suggester share one `generateContent` call (`callGenerateContent`).
- `ANSWER_ENGINE_FIXTURES=1` also switches prompt suggestions to the synthetic fixture.

## Alert preferences (2026-11-30)

### Added

- Per-member alert preferences per organization: choose alert kinds and mute brands (Settings → Alert preferences). Stored as opt-outs, so new kinds and brands are on by default.
- The worker filters alert recipients by preference (`shouldNotify`).
- `notification_preferences` table: tenant read, owner-only insert/update (RLS).

## Visibility alerts and notifications (2026-11-30)

### Added

- Visibility alerts for brand lost, brand gained and position decline, delivered as in-app notifications to every member, atomically with the answer and its change.
- `notifications` table with recipient-level RLS and `withTenantUser` (org + user context).
- Header bell with unread count, Notifications page, open-and-mark-read, mark all as read.

### Changed

- `describeChange` moved into the domain so alerts and the dashboard share wording.

### Fixed

- Test procedure: stale background workers (left running when only the `npx` wrapper was stopped) are now killed by command line before e2e runs.

## Answer change detection (2026-11-30)

### Added

- Structured change detection between consecutive answers to the same prompt by the same engine: brand lost/gained, position moved, competitors and sources added/removed. Recorded atomically with the answer.
- `answer_changes` table (enum kind, RLS, insert-only for the app).
- "What changed" feed on the visibility dashboard; previous-answer comparison on the evidence page.
- Unit (diff and descriptions), integration (pipeline, privacy, immutability) and e2e coverage; verified against two real Gemini answers (no false positive from rewording).

## Gemini engine and engine comparison (2026-11-30)

### Added

- Gemini answer engine (`generateContent`, default `gemini-2.5-flash`) as "model knowledge" (`api_model`). No Google Search grounding: Google's terms forbid analyzing Grounded Results (ADR 0012).
- Real Gemini response and error fixtures; error classification (including 400 `API_KEY_INVALID` as auth).
- "By answer engine" comparison on the visibility dashboard; shared collection-method labels.
- Opt-in live e2e spec (`E2E_LIVE_GEMINI=1`); first verified live monitoring run.

## Team invitations (2026-11-30)

### Added

- Invitations: create (email + role, owner-only for owners), list, revoke and re-invite on the Team page, with a one-time shareable link.
- Link security: hashed tokens, 7-day expiry, single use, email match.
- `/invite/[token]` page with sign-up/sign-in return via a validated `next` parameter.
- `withInviteToken` context and migration `invitations` (RLS: one-row token read; no DELETE grant).
- Integration (7), unit (8, web) and e2e (1) tests.

### Changed

- E2E runs against a production build on port 3101 instead of the dev server, so hot reload can no longer disturb tests.

## Automatic monitoring, trends and prompt-level visibility (2026-11-30)

### Added

- Per-brand automatic monitoring (off / daily / weekly) with next/last run status.
- Workers cron dispatcher `visibility.dispatch-schedules`: reads due schedules through a read-only scheduler context, claims each one atomically and queues runs through the same path as manual runs.
- `JobQueue.runSystemJob` and `withScheduler`; migration `monitoring_schedules` with its RLS policies.
- Daily brand mention-rate chart and visibility-by-prompt table.

### Changed

- Exported domain services are `async` (errors always reject).
- Playwright artifacts are written to the OS temp directory (fixes dev-server reload loops during e2e).

## Phase 2 visibility vertical slice (2026-11-30)

### Added

- Competitors (domain, aliases, per-brand limit) and prompts (country, pause/resume, active limit); brand aliases.
- `@acknowleg/answer-engines`: adapter contract, OpenAI Responses API adapter (web search, citations, consulted sources), fixture adapter, credential-based registry, provider error classification.
- Job `visibility.run-prompt`: budget check, raw answer storage, usage metering, mention extraction, citation classification and an atomic evidence write. A retry reuses the stored answer.
- Visibility metrics (mention rate, share of voice, average position, cited domains, daily series).
- UI: brand tabs, visibility dashboard, answer evidence page, AI Visibility entry, Usage settings page.
- Usage metering (`usage_events`, append-only) and entitlements (`entitlements`, config defaults with per-organization overrides).
- Migration `visibility` with RLS on 8 new tables; integration, isolation and e2e coverage (79 unit, 59 integration, 6 e2e).

### Changed

- Brand pages are split into Visibility / Prompts / Competitors / Settings tabs; the brand delete button uses a shared confirmation component.
- Prompts and competitors with answer history cannot be deleted (prompts can be paused).

## Phase 1 foundation (2026-11-30)

### Changed

- `rls` migration: the `pgboss` schema is created with plain grants instead of `AUTHORIZATION agp_app`, so non-superuser owner roles (Neon, RDS) can run it.
- Playwright artifacts moved to `.playwright/` (repo root). Writes inside `apps/web` caused dev-server reload loops.
- Development database can be Neon; setup documented in `docs/operations/local-development.md`.

### Added

- Monorepo (pnpm 12 + Turborepo), TypeScript 6 strict, ESLint (type-aware), Prettier.
- PostgreSQL 18 (Docker Compose) and Prisma 7.10 with a multi-file schema, initial migration and RLS migration.
- Row-Level Security on `organizations`, `memberships`, `brands`, `job_runs`, `audit_logs` with transaction-local tenant context (`withTenant`, `withUser`); non-bypass runtime role `agp_app`.
- Better Auth email/password authentication with database sessions.
- Organizations, memberships and code-defined role permissions with domain invariants (last owner, owner-only grants, no self-role change).
- Brands CRUD with domain normalization; append-only audit log.
- Next.js 16 app shell: collapsible sidebar, organization switcher, user menu, onboarding, brands, team, organization settings, audit log pages; loading, empty, error, not-found and forbidden states.
- REST API v1: `GET /api/v1/me/organizations`, brand collection and item routes; standard envelope, request IDs, CSRF origin check.
- Job foundation: `defineJob`, `JobQueue` interface, pg-boss implementation, `job_runs` tracking (idempotency, retries, progress), workers app.
- Storage abstraction with tenant-namespaced keys and a local driver.
- `@acknowleg/http` SSRF-safe fetch (ADR 0011).
- AI crawler access check (robots.txt, RFC 9309 evaluation for 16 AI crawler tokens) as the first background job.
- Tests: 59 unit, 43 integration/tenant-isolation, 5 Playwright e2e (one opt-in with external network).
- GitHub Actions CI workflow.
- Product, architecture, database, API, security and operations documentation; ADRs 0001–0011.
