# ADR 0021 — AI crawler and AI referral analytics from uploaded access logs: aggregates only, IP-range verification

**Status:** Accepted · 2026-12-01

## Context
Phase 5 asks for crawler events from logs (CRW-001…006, CRW-010, CRW-024) and AI referral traffic (CRW-011). CDN integrations (Cloudflare, Vercel, CloudFront…) need customer account access and are blocked until it is provided. Uploaded access logs (CRW-010) work for any site today. Access logs contain IP addresses, which are personal data.

## Decision
- **Upload.** A user uploads an Apache/nginx *combined* format log, plain or gzip, up to **10 MB**. That matches the proxy's default 10 MB request buffer (`proxyClientMaxBodySize`); a larger body would be truncated silently. Server actions allow 11 MB. The file goes to tenant storage and the job `website.process-log` is queued.
- **Streaming.** The worker decompresses and reads the file line by line with a **300 MB decompressed cap** (gzip-bomb protection) and aggregates incrementally. 200,000 lines take about 0.8 s with about 1 MB of heap growth. The first version, which held the decoded file in memory, peaked near 195 MB.
- **Privacy.** IP addresses are used only to verify crawlers. **Only aggregates are stored:**
  - daily hits per crawler, verification status and status class;
  - top 50 paths per crawler;
  - daily AI-referred visits per source and landing path.

  Query strings are stripped (they can carry emails or tokens). The file is deleted after processing, or after the final failed attempt. The aggregates and "processed" status commit in one transaction, so a retry can never count a file twice.
- **Crawlers** are identified by user-agent token (the 16-crawler registry, longest token first). **Verification** checks the IP against the operator's published range file, verified reachable 2026-12-01: OpenAI GPTBot, OAI-SearchBot and ChatGPT-User; Googlebot; PerplexityBot and Perplexity-User; Bingbot. Each request is one of:
  - `verified`;
  - `not_in_ranges` (likely spoofed);
  - `no_published_ranges` (e.g. ClaudeBot, CCBot);
  - `ranges_unavailable`.

  Range files are cached for 24 h per worker.
- **AI referrals** are human visits (no bot user agent, GET, status < 400) whose referrer host is an AI assistant: ChatGPT, Perplexity, Gemini, Copilot, Claude, Meta AI, DeepSeek, Grok, You.com, Poe.
- **Overlapping uploads** would count requests twice; the dashboard reports overlaps. Deleting an upload deletes its aggregates.

## Consequences
- Works for any site without integrations. CDN connectors (CRW-009, CRW-INT-*) remain blocked on customer access and would feed the same aggregates.
- Only the combined format is understood; JSON and CDN-specific formats come with their connectors.
- User-agent identification can be spoofed. Verification addresses this where operators publish ranges; elsewhere the UI says the requests cannot be verified.
- **Referrals are a lower bound:** many AI apps send no referrer.
