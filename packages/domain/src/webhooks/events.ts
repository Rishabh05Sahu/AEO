import { createHmac, timingSafeEqual } from "node:crypto";
import { ALERT_KINDS } from "../notifications/alert-preferences";

/**
 * API-04 event catalog: every alert the app raises is also a webhook event (same type names),
 * plus `webhook.test`. Payload:
 * { id, type, createdAt, organizationId, brandId, data: { title, body, url, sourceId } }.
 */
export const WEBHOOK_EVENTS = [
  ...ALERT_KINDS.map((k) => ({ type: k.kind, label: k.label })),
  { type: "webhook.test", label: "Test event sent from the Webhooks page" },
] as const;
export const WEBHOOK_EVENT_TYPES = WEBHOOK_EVENTS.map((e) => e.type);

export const SIGNATURE_HEADER = "agp-signature";
/** Receivers should reject events older than this (replay protection). */
export const SIGNATURE_TOLERANCE_SECONDS = 300;

/**
 * Stripe-style signature: `t=<unix seconds>,v1=<hex HMAC-SHA256(secret, "<t>.<raw body>")>`.
 * Receivers recompute it over the raw request body and compare in constant time.
 */
export function signPayload(secret: string, body: string, timestamp: number): string {
  const digest = createHmac("sha256", secret).update(`${timestamp}.${body}`).digest("hex");
  return `t=${timestamp},v1=${digest}`;
}

/** Reference verifier (also used in tests and shown in the docs). */
export function verifySignature(secret: string, body: string, header: string | null, now = Date.now()): boolean {
  const parts = Object.fromEntries((header ?? "").split(",").map((p) => p.split("=", 2) as [string, string]));
  const t = Number(parts.t);
  if (!Number.isInteger(t) || !parts.v1 || Math.abs(now / 1000 - t) > SIGNATURE_TOLERANCE_SECONDS) return false;
  const expected = Buffer.from(signPayload(secret, body, t).split("v1=")[1]!, "hex");
  const given = Buffer.from(parts.v1, "hex");
  return expected.length === given.length && timingSafeEqual(expected, given);
}
