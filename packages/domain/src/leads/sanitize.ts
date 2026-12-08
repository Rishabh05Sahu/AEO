import { MAX_EXTRA_FIELDS, MAX_FIELD_LENGTH } from "./leads.schema";

/**
 * Field names that must never be stored even if a site's form sends them: credentials, payment
 * data, government ids and anti-forgery tokens. The tracking script skips them too; this is the
 * server-side guarantee.
 */
const FORBIDDEN_FIELD =
  /pass(word)?|pwd|secret|token|csrf|xsrf|captcha|card|cc-?(num|number|cvc|exp)|cvv|cvc|iban|account.?number|routing|ssn|aadhaar|pan.?(no|number|card)|passport/i;

/** Keeps at most 20 plain string fields, each trimmed to 500 characters. */
export function sanitizeFields(fields: Record<string, unknown> | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  if (!fields) return result;
  for (const [rawName, value] of Object.entries(fields)) {
    if (Object.keys(result).length >= MAX_EXTRA_FIELDS) break;
    const name = rawName.trim().slice(0, 100);
    if (!name || FORBIDDEN_FIELD.test(name)) continue;
    if (typeof value !== "string" && typeof value !== "number" && typeof value !== "boolean") continue;
    const text = String(value).trim().slice(0, MAX_FIELD_LENGTH);
    if (text) result[name] = text;
  }
  return result;
}

/** Path of a page URL for display ("/pricing"), never the query string (it may carry personal data). */
export function pagePath(url: string): string {
  return URL.parse(url)?.pathname ?? "/";
}
