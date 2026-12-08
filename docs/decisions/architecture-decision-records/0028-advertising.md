# ADR 0028 — Advertising: report imports today, rule-based recommendations, approval-gated changes executed at most once

**Status:** Accepted · 2026-12-02

## Context
Phase 11 exit criterion: "real ad account syncs; an approved budget change executes once and is audited." API access to Google Ads, Meta and LinkedIn requires approvals only the customer can obtain:
- a Google Ads developer token plus OAuth;
- a Meta app with `ads_read` / `ads_management` through App Review;
- LinkedIn Marketing Developer Platform access.

We do not fake ad data.

## Decision
- **Data today comes from the customer's own exports.** Campaign reports broken down by day from Google Ads, Meta Ads Manager or LinkedIn Campaign Manager are uploaded as CSV.
  - The parser recognises each platform's column names, skips title lines and "Total" rows, and accepts `$1,234.56`, `--` and ISO, "Nov 3, 2026" or US M/D/YYYY dates. Ambiguous D/M dates are refused.
  - Money is stored as integer micros, so there is no floating point.
  - Each upload is an `ad_import` (filename, rows, period), recorded as provenance. A newer export of the same campaign-days replaces them instead of double counting.
- **Metrics:** totals as reported, plus CTR, CPC, CPM, CPA and ROAS (null when the denominator is 0; ROAS only when the report has conversion value). They are computed over the last 14 days *of imported data* and labelled with the dates, since exports are rarely up to today.
- **Recommendations** (`ads-rules-v1`) are rules, not AI, and each states its numbers:
  - spend without conversions;
  - CPA at least 30% below the account (scale +20%), unless CPA is rising;
  - CTR under half the account;
  - CPA up 30% or more on the previous window.

  An import that produces high-priority items alerts members once.
- **Budget changes** (ADV-20):
  - **Proposal:** a member proposes a daily budget change, bounded to at most ×2 or a 90% cut per step, for a campaign present in the reports.
  - **Approval:** an admin or owner other than the proposer (owners may approve their own, audited) approves it.
  - **Execution:** the change job claims it with a conditional `approved → executing` update, so a second delivery does nothing, and calls the platform's `AdsWriter` with the change id as the idempotency key. It is never retried automatically, because a timeout can hide an applied change.
  - **Audit:** every outcome (executed, failed or **blocked**) is audited and notified.
  - **Without a connected API,** approved changes end `blocked`, with exactly what credentials the platform needs.

## Consequences
- **Integration-tested:**
  - a Google Ads-format export of 84 rows for 3 campaigns gives exact metrics;
  - the rules fire as designed;
  - a re-import replaces rows instead of double counting;
  - an approved change with a recording connector, delivered twice, was applied once, audited as requested → approved → executed;
  - the same flow without a connector ends `blocked`;
  - permissions and tenancy hold.
- **The exit criterion is partly met:**
  - Report import works with real exports today.
  - API sync (ADV-01..03) and live execution are **Blocked** until the customer provides credentials. The execution mechanics and auditing are in place and tested.
- **Not built:**
  - ad group reporting (ADV-06);
  - creative drafts (ADV-07);
  - competitor ad libraries (ADV-08);
  - audience suggestions (ADV-19);
  - OpenAI Ads (ADV-04, no official advertiser API).
