# ADR 0039: Lead capture from the brand's website through the tracking script

**Status:** Accepted · 2026-12-04

## Context
Visibility alone does not sell: brands want to see who contacted them and which of those leads came from AI assistants, and to follow up fast. The tracking script (REV-01) already runs on the brand's pages and classifies every visit's source (ChatGPT, Perplexity, Gemini, search and others). Revenue attribution (ADR 0030) joins visits to CRM leads by a salted email hash, but needs a CRM.

## Decision
- **Capture without changing the form.**
  - The script watches forms marked `data-lead-form`. On submit it sends a copy to `POST /api/leads`; the form still submits to its own handler.
  - `agp.lead({...})` covers custom JavaScript forms.
  - Fields named like passwords, payment cards, IBAN or account numbers, government IDs (SSN, Aadhaar, PAN, passport) and CSRF or captcha tokens are skipped in the browser, and dropped again on the server.
  - At most 20 extra fields of 500 characters are kept.
- **Contact details are stored in plain text, unlike tracked identities.** Following up a lead is the lead's purpose. They stay inside the organization (RLS on `leads`), appear in the organization export, are deleted with the organization, and can be deleted individually (`revenue:manage`).
- **AI involvement is decided at capture, from the visits.**
  - **direct:** the visit that sent the form came from an AI assistant.
  - **assisted:** an earlier visit within the site's lookback did.
  - **none:** otherwise.

  This uses the same channel rules as attribution. The visitor's identity hash is set as `identify()` would, so later CRM imports attribute the same person.
- **Do Not Track:** pageviews stay off and no visitor id is created. A form the visitor chooses to submit is still captured, without visit history (channel "unknown").
- **Abuse controls:**
  - the site key works only from the site's allowed hosts and a matching Origin;
  - a hidden honeypot field is injected into marked forms, and filled submissions are dropped silently;
  - rate limits are 10 a minute per address and key, and 300 an hour per site;
  - bodies are limited to 16 KB;
  - the same email within 10 minutes merges into the first lead, and never blanks fields already received.
- **Alerts:**
  - **In-app alert** (`lead.captured`) to every member who has it on, *without* contact details, because viewers lack `revenue:read`.
  - **Webhook event** through the existing outbox.
  - **Sales email** with the details (job `leads.notify-sales`) only to members with `revenue:read` who have the alert on for the brand.
- **Permissions:**
  - listing and CSV export need `revenue:read` (member and above);
  - status changes need the new `lead:manage` (member and above);
  - deleting needs `revenue:manage` (admin).
- **CSV export:** cells that start with `= + - @` are prefixed with an apostrophe (CSV injection), and the file has a BOM for Excel.

## Consequences
- **Leads appear without a CRM**, and AI-sourced leads can be counted the day the script is installed.
- **Tests:**
  - **integration:** direct, assisted and none labels; Do Not Track; honeypot; merge on repeat; foreign host and origin refused; sensitive fields dropped; alerts without personal data; sales emails only to revenue roles and respecting preferences; permissions and isolation; formula-safe CSV;
  - **e2e:** a real browser on a simulated customer site arriving from ChatGPT.
- **The sales email needs SMTP**, otherwise it is logged in development only. WhatsApp alerts need Meta's WhatsApp Business API approval.
- **Not built:**
  - pushing leads into HubSpot (the connection is read-only today);
  - lead scoring;
  - an AI sales assistant widget;
  - consent text injected into forms (the customer's form owns its consent wording).
