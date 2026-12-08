# ADR 0027 — Sheets with AI columns: per-row cells with input hashes, batched runs, budget halts; versioned skills

**Status:** Accepted · 2026-12-02

## Context
Phase 10 exit criterion: "1,000-row AI column runs within quotas with per-row status and export." Bulk AI work fails in three ways:
- one bad row breaks everything;
- re-running repays for rows that were already done;
- a run silently overspends.

## Decision
- **Sheets are relational**, not one JSON document:
  - columns: input or AI;
  - rows: input values as JSONB;
  - **cells** for AI outputs, one per (row, column), each with its own status (pending, done, failed, skipped), error, engine, model, writer version, skill version and **input hash**.
  - Limits: 2,000 rows and 20 columns per sheet.
- **Runs:**
  - **Start:** hashes each row's inputs together with the column instruction and skill version. Only rows whose cell is missing, failed, skipped or computed from different inputs are queued (two bulk statements, so 2,000 rows fit in a short transaction). The estimate shown before a run counts exactly these rows: one AI call each, against the calls left this month.
  - **Batches:** a run is processed in batches of 25 (5 calls in flight), and each batch queues the next. A row's failure marks only that cell failed; a provider outage retries the batch.
  - **Budget:** every call goes through the metered call, which checks the monthly budget first. When the budget is reached, the remaining cells become `skipped` ("Monthly AI budget reached") and the run ends `halted`. A later run picks them up.
  - Raw responses are stored per cell, so a retried batch never pays twice.
- **Prompt construction:** the column instruction and skill text are placed as instructions; the row's values are fenced as data that must not be obeyed.
- **Export** (CSV/JSON) applies the page's filter (AI cell status, text) and adds a status column per AI column.
  - CSV cells starting with `= + - @` are prefixed with an apostrophe, against formula injection.
  - Files are sent as attachments with `nosniff`.
- **Skills:**
  - Org-scoped, versioned instruction sets: writing guidelines, standards, procedures, report templates.
  - Every save is a new version; cells record the version they used, and changing a skill marks its cells for recomputation.
  - A platform library provides editable copies (COL-17); organizations never edit the originals.
- **Permissions:** `sheet:write`, `skill:write` and, for running AI columns, `agent:run` (members).

## Consequences
- **Integration test** with a fixture model:
  - 1,000 rows (two designed to fail) produce 998 done and 2 failed in 40+ batches, with 998 metered calls.
  - The re-run recomputes only the 2 failed rows.
  - Filtered CSV and JSON exports are exact.
  - With a 30-call budget, 100 rows produce 30 done and 70 skipped (halted).
  - A skill change recomputes exactly the affected cells.
- **The default plan allows 300 AI calls a month,** so a 1,000-row run halts unless the plan allows more. This is by design; the estimate says so before the run.
- **Not built yet:**
  - formula columns (COL-07);
  - variant comparison (COL-08);
  - pushing rows into the prompt library (COL-02);
  - bulk page and content operations (COL-03/04);
  - real-time co-editing (Yjs).
