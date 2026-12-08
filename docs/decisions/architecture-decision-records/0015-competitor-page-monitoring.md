# ADR 0015 — Competitor page monitoring: robots-respecting fetches, text snapshots, order-insensitive line diffs

**Status:** Accepted · 2026-12-01

## Context
Phase 4 requires "competitor changes detected with before/after evidence". This covers landing pages (CMP-007), changelogs (CMP-011), change history (CMP-018) and alerts (CMP-017). Pricing, feature and integration extraction (CMP-008/009/010, the product graph) build on page snapshots. The product principles require lawful collection: public pages only, robots.txt respected, no circumvention.

## Decision
- **What is watched:** URLs a person adds, on the competitor's own domain or its subdomains. A competitor needs a domain first. Fragments are removed. There is a limit of 30 watched pages per organization.
- **Fetching:** robots.txt is checked first for the product token `AcknowlegBot` (named `AIGrowthPlatformBot` before the rename, ADR 0037), following RFC 9309:
  - a 4xx (missing) robots.txt allows everything;
  - a 5xx or unreachable robots.txt means the page is not fetched;
  - a disallowing rule is recorded as "Blocked by robots.txt (rule)".

  Pages are fetched with the SSRF-safe fetcher (ADR 0011): 20 s timeout, at most 10 MB. Mixpanel's pricing page alone is over 3 MB, mostly inline data. The fetch code lives in a worker-only module, so it never reaches the web bundle.
- **What is compared:** readable text from the HTML. Scripts, styles, `head`, `nav`, `footer`, templates, SVG and iframes are dropped; block elements become lines; entities are decoded. Content rendered by JavaScript is not seen, and the UI says so.
- **Snapshots** are written only when the text changes, with raw HTML and text in tenant storage and hash and metadata in `competitor_page_snapshots`. This keeps storage proportional to real changes, not to days.
- **Changes:** lines are compared as a multiset (`diffLines`), so moving a block is not a change while a new price, plan line or changelog entry is. Each change stores up to 100 added and 100 removed lines plus the true totals, links to its before and after snapshots, and alerts members with the new opt-out kind `competitor.page_changed`.
- **Schedule:** pages are re-read daily by the cron dispatcher `competitors.dispatch-page-checks`. It uses the same pattern as the other schedulers: the scheduler context reads ids and timing only, each page is claimed in its own tenant, and every check is queued idempotently. "Check now" queues an immediate check.
- **Evidence is protected:** snapshots and changes are insert-only for the app. A page with recorded changes can be paused but not removed.

## Consequences
- **Live check:**
  - PostHog, Amplitude and Mixpanel pricing pages give 271, 764 and 2,142 lines of text, with real prices.
  - Two loads three seconds apart gave identical text on all three pages, so there were no false changes.
  - The first version's 3 MB limit failed on Mixpanel, which is why the limit is 10 MB.
- **Known gaps:**
  - JavaScript-only pages need a headless rendering worker, planned for Phase 5.
  - Site chrome that is not inside `nav` or `footer` (for example a header menu) is included. It rarely changes, but a redesign shows up as a large change.
  - A line-level diff shows a changed price as one line removed and one added; extracting structured prices (CMP-G04) comes next.
