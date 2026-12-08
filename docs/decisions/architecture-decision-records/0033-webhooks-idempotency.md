# ADR 0033 — Webhooks through a transactional outbox; idempotency keys claimed before running

**Status:** Accepted · 2026-12-04

## Context
Phase 14 also calls for outgoing webhooks (API-04) and `Idempotency-Key` on POST (API-05, api-conventions §5). Events must never be sent for work that was rolled back, and must not be lost during a receiver outage. A retried API call must not create something twice, even when the two copies arrive at the same time.

## Decision
- **Events = alerts.** Every in-app alert kind (13: visibility changes, competitor changes, fact-check issues, content review and publishing, opportunities, workflows, ads) is a webhook event with the same name, plus `webhook.test`.
  - Payload: `{ id, type, createdAt, organizationId, brandId, data: { title, body, url, sourceId } }`.
- **Transactional outbox.** `notifyMembers` calls `recordWebhookEvent` inside the caller's tenant transaction, before deciding which members get an in-app alert. Each active, subscribed endpoint gets a `webhook_deliveries` row. A rolled-back transaction leaves no event, and member alert preferences do not suppress webhooks.
- **Sending.**
  - The `webhooks.dispatch` system job runs every minute. In the scheduler context, a SELECT-only policy on deliveries applies; endpoints and secrets are not visible there. It queues one `webhooks.deliver` attempt per due delivery, keyed by delivery and attempt.
  - The attempt POSTs through the SSRF-guarded transport (10 s timeout). Any 2xx is success.
  - Retries are scheduled in the database: 1 min, 5 min, 30 min, 2 h, 6 h, 12 h, 24 h, then `failed`, about two days in total. They are not pg-boss retries, so an outage only delays events.
  - An endpoint is switched off after 50 consecutive failed attempts. Latency is up to one minute; "Send test event" queues at once.
- **Signing.**
  - `agp-signature: t=<unix>,v1=<hex HMAC-SHA256(secret, "<t>.<raw body>")>`, plus `agp-event-id` (stable across retries, for deduplication) and `agp-event-type`.
  - Secrets (`whsec_…`) are shown once, stored encrypted per organization (needed for signing), and can be rotated.
  - HTTPS only. Plain http is allowed only for origins in `WEBHOOK_DEV_ALLOWED_ORIGINS`, outside production. Admins only (`webhook:manage`).
- **Idempotency.**
  - A POST with `Idempotency-Key` first *claims* the (organization, key) row (status 0). A concurrent duplicate gets 409 "in progress"; it never runs twice.
  - On completion the status and body are stored. A retry with the same method, path and body gets them back with `Idempotent-Replayed: true`. The same key with a different request gets 409.
  - Errors and 5xx release the claim, so the call can be retried. Keys live for 24 hours; an expired key is replaced on next use.

## Consequences
- **Integration-tested:**
  - signed delivery verified with the reference verifier;
  - subscription filtering, delivery despite muted alerts, rollback leaving no event;
  - the full retry schedule ending in failure, auto-disable, test events;
  - admin-only management, cross-organization isolation, and the scheduler not seeing endpoints;
  - idempotent replay, conflict, concurrent duplicate, failure release, 24-hour expiry, per-organization keys.
- **End to end:** the HTTP replay header and a single created prompt.
- **Not built:** old delivery rows are not cleaned up yet (retention job to come with Phase 15 data-retention work), and there is no manual redelivery of a `failed` delivery from the UI.
