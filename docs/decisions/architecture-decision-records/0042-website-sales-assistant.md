# ADR 0042: Website sales assistant that answers only from verified facts

**Status:** Accepted · 2026-12-04

## Context
Visitors arriving from AI assistants often have one more question before they buy or book. A chat on the brand's site can answer it and capture the lead. It must not invent prices, promises or numbers, and it must not let a visitor talk it into misbehaving.

## Decision
- **Widget:** the tracking script renders it when the script tag has `data-assistant` **and** an admin enabled the assistant for the site (off by default).
  - It uses an open shadow root, so styles do not clash.
  - All text is set with `textContent`, never HTML.
  - When the reply asks for contact details, it offers an email field that submits through lead capture, with the conversation id. The lead and the conversation are linked.
- **Public endpoint `/api/assistant`:**
  - `GET` returns the configuration;
  - `POST` handles one message.
  - Same checks as lead capture: site key, allowed hosts and Origin.
  - Messages are limited to 500 characters, with 20 messages per conversation.
  - Rate limits: 6 a minute per address and key, 600 an hour per site.
- **What the model may say:** only the brand's active claims (C…) and its description (B1).
  - The visitor's text is fenced as untrusted data.
  - History comes from the stored conversation, never the browser.
  - Gemini structured output, temperature 0.2 (`sales-assistant-v1`).
- **Code verification (`verifyReply`):**
  - links and markdown are stripped;
  - cites are limited to real evidence ids;
  - any number not present in the evidence replaces the whole reply with a fallback that asks for an email.
- **Cost control:** each reply is one answer-engine call against the organization's monthly plan limit. Without budget, a model or any evidence, the fallback is shown and the model is not called.
- **Data:** conversations are stored per organization (`assistant_conversations`, RLS). They are listed on Revenue › Assistant, and exported and deleted with the organization.

## Consequences
- A brand with few facts gets short, safe answers. The page shows how many facts are available.
- **Non-numeric overstatements** ("the fastest") are not detected by code; the instruction forbids them. This is the same limit as ads and battlecards.
- **Not built:** streaming replies, uploading documents as knowledge, languages beyond what the model answers in, and human handover inside the chat.
