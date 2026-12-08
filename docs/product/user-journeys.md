# Key User Journeys

_Last updated 2026-11-29. Each journey lists the steps, the system behaviour behind them and the modules involved. Phase = when the journey first works end-to-end._

## J1 — Onboarding to first evidence (Phase 1–2) · PLT, VIS, PRM, CMP
1. **Sign up** with email/password → session cookie set.
2. **Create organization** ("Acme Inc") → user becomes owner; redirected to `/o/acme`.
3. **Register brand**: name, primary domain (normalized), description.
4. **Add competitors**: names and domains (suggestions later from CMP discovery).
5. **Add website** for the brand (sitemap discovered in Phase 5).
6. **Create or discover prompts**: enter prompts or generate candidates (labelled model-generated); tag persona, locale, intent.
7. **Start monitoring**: choose supported engines; UI shows each engine's collection method and whether live credentials are configured. Unconfigured engines are shown as unavailable, never simulated.
8. **Worker runs** prompt jobs → raw response stored → mentions, positions, citations extracted → metrics computed.
9. **Dashboard** shows visibility, share of voice vs competitors and citations — each metric clickable to the answer snapshots behind it, with engine, model, locale, timestamp and collection method.

## J2 — Agency manages multiple clients (Phase 15) · COL, API
1. Agency owner creates agency organization; links client organizations (client approves link or agency creates on client's behalf).
2. Assigns staff to clients with scoped grants.
3. Switcher shows agency and client orgs; each client's data remains isolated by RLS.
4. Agency roll-up report aggregates per authorized client; white-labelled external report link shared with client.
5. Revoking a grant removes staff access immediately.

## J3 — Investigate a visibility decline (Phase 2–8) · VIS, CMP, AGT
1. Visibility alert: "Share of voice on 'CRM for agencies' prompts fell 18% week-over-week (Perplexity, US)".
2. User opens the alert → trend chart filtered to engine/locale/prompt group.
3. Answer change detection shows before/after snapshots; competitor X newly recommended.
4. Citation view: X now cited from a new review-site listicle; brand's comparison page no longer cited.
5. Asks the AI Marketer "why did we lose share here?" → grounded answer citing the snapshots and citations.
6. Clicks *Create task* → project task "Pitch listicle publisher; refresh comparison page".

## J4 — Fact-check and correct (Phase 6) · FCT, DIF-06
1. FactCheck flags "ChatGPT states our Starter plan is $99/mo" vs approved claim "$49/mo" (evidence: pricing page, verified 2026-10-01).
2. Issue shows the answer snapshot, cited sources that carry the old price, and priority (high-intent prompts affected).
3. User assigns owner → suggested correction: update outdated third-party listing, add clear pricing schema on site.
4. Issue tracked over subsequent runs; resolved automatically when engines stop repeating the wrong claim for N consecutive runs; history retained.

## J5 — Content brief → draft → approval → publish (Phase 7) · CNT, COL
1. From a content-gap opportunity, user creates a brief (target prompts, audience, outline, required claims with evidence).
2. Generates a draft (job, metered) using the brand writing skill; unverified claims highlighted.
3. Edits in the editor; optimization score and suggestions update.
4. Requests approval; approver comments, then approves.
5. Publishes to WordPress as draft or scheduled; publishing job records CMS post ID and revision; rollback offered if supported.
6. Experiment registered automatically (DIF-07); results appear after the measurement window.

## J6 — Opportunity → project → tasks (Phase 8) · AGT
1. Opportunities inbox lists scored items (e.g. "Missing comparison page vs Competitor Y — 14 high-intent prompts").
2. User converts to a project with objective "Win 'Y alternatives' prompts", tasks, owners, deadlines; linked prompts and pages.
3. Baseline metrics captured at link time.
4. Progress and results show current vs baseline with the same metric definition.

## J7 — Agent workflow with human approval (Phase 9) · AGT, COL, CNT
1. User describes: "Every Monday, find pages with citation decay, draft refresh suggestions, and send them to Slack for approval before creating CMS drafts."
2. System generates a workflow (schedule → page query → AI node with skill → approval node → CMS draft action → Slack message); validation rejects any non-allowlisted tool.
3. User test-runs on sample data, publishes version 1.
4. Monday run executes; approval request posted; approver approves two of five items.
5. CMS drafts created for approved items only; run history shows every step, cost and output.

## J8 — Connect crawler logs (Phase 5) · CRW
1. Integrations → CDN → Cloudflare: user grants scoped API token (or configures log push to our ingestion endpoint).
2. Connection test validates scopes; first ingestion job runs.
3. Crawler Analytics shows verified AI crawler hits (verification by documented IP ranges / reverse DNS), frequency, status codes, blocked requests per URL.
4. Alert: "GPTBot received 403 on /pricing for 3 days" → recommendation to adjust WAF rule. Crawl data is never presented as indexing or citation evidence.

## J9 — Revenue attribution (Phase 12) · REV, DIF-02
1. Connect GA4 (or install first-party tracking) and HubSpot.
2. System classifies AI-referred sessions (documented referrer list) and syncs leads, deals and revenue.
3. Revenue dashboard shows AI-referred visitors → leads → qualified leads → pipeline → closed revenue, each labelled direct, assisted or influenced with lookback window.
4. Contribution view ranks content and campaigns; prompt contribution labelled as modelled.

## J10 — Developer uses API / MCP (Phase 14) · API
1. Admin creates API key with `visibility:read`, `prompt:write` scopes.
2. Developer calls `GET /api/v1/orgs/{orgId}/visibility/summary`; pagination and rate-limit headers returned.
3. Registers a webhook for `opportunity.created`; verifies signatures.
4. Marketer connects an MCP client with OAuth; asks "which competitor gained most visibility this month?" — the MCP tool calls the same domain service under the same tenant context.

## J11 — Competitor pricing change alert (Phase 4) · CMP, DIF-09, DIF-05
1. Scheduled crawl detects Competitor Z's pricing page changed.
2. Diff shows before/after with structured extraction (new "Pro" tier at $79).
3. Product graph updated as unverified; analyst reviews and accepts.
4. Battlecard flags the change; alert sent to the sales-enablement channel.

## J12 — Admin manages team and security (Phase 1–15) · PLT, API
1. Owner opens Settings → Team; changes a member to viewer; the server rejects any attempt by an admin to grant owner.
2. Audit log records the role change with actor, IP and request ID.
3. Enterprise: enforce SSO for the company domain; SCIM deprovisioning removes memberships.

## J13 — Bulk prompt research in Sheets (Phase 10) · COL, PRM
1. New sheet from "Prompt research" template; paste 200 seed topics.
2. Add AI column "Generate 5 buyer prompts per topic" with research skill; cost estimate shown; run.
3. Filter rows, select 300 prompts → *Add to prompt library* with persona and locale tags.
