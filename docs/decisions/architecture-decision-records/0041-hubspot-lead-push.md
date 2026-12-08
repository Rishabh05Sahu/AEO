# ADR 0041: Push website leads to HubSpot as contacts (optional write scope)

**Status:** Accepted · 2026-12-04

## Context
Sales teams work in their CRM. HubSpot was connected read-only (ADR 0031) for attribution. Asking every customer for write access would block those who only want attribution.

## Decision
- **Scope:** `crm.objects.contacts.write` is an **optional** scope. It is requested with `optional_scope` and declared in the app's `optionalScopes`. Granted scopes from introspection are stored on the connection.
- **Switch:** an admin turns on "Send new leads to HubSpot" (`push_leads`). This is refused unless the connection has the write scope; the page then offers to reconnect.
- **Job `leads.push-crm`** for each new (not merged) lead:
  - `PATCH /crm/v3/objects/contacts/{email}?idProperty=email` with only the fields the lead has, so nothing already in HubSpot is blanked;
  - on 404, `POST` the contact with `lifecyclestage=lead`;
  - on 409 (a race), `PATCH` again.
  
  The mapped properties are email, firstname or lastname (split from name), phone, company and message.
- **Results:** recorded on the lead (`crm_status`: pending, sent or failed, plus the contact id or the error). Refusals (403, revoked tokens) are not retried; network errors, 429 and 5xx are retried by the job.
- **Transport:** the shared transport gains `PATCH`, still SSRF-guarded.

## Consequences
- **Existing connections keep working;** lead push needs a reconnect after the app update.
- **The HubSpot app must be re-uploaded** (`hs project upload`) with the new optional scope before the consent screen offers it.
- **Not done:**
  - the AI source is not written to a custom HubSpot property (that needs a schema scope);
  - no timeline note is added;
  - other CRMs are not supported.
