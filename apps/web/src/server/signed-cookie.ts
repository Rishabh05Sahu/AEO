import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";

/** HMAC-signed JSON for short-lived cookies (e.g. OAuth state), keyed with the app's auth secret. */
function key(): string {
  const secret = process.env.BETTER_AUTH_SECRET;
  if (!secret || secret.length < 32) throw new Error("BETTER_AUTH_SECRET is not configured");
  return secret;
}

const sign = (payload: string) => createHmac("sha256", key()).update(payload).digest("base64url");

export function sealValue(value: unknown): string {
  const payload = Buffer.from(JSON.stringify(value)).toString("base64url");
  return `${payload}.${sign(payload)}`;
}

/** The value, or null when the cookie is missing, malformed or not signed by us. */
export function openValue<T>(sealed: string | undefined): T | null {
  if (!sealed) return null;
  const [payload, signature] = sealed.split(".");
  if (!payload || !signature) return null;
  const expected = Buffer.from(sign(payload));
  const given = Buffer.from(signature);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  try {
    return JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as T;
  } catch {
    return null;
  }
}
