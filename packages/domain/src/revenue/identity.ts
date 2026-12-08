import { createHash, randomBytes } from "node:crypto";

/** Emails are compared case-insensitively and without surrounding spaces. */
export function normalizeEmail(email: string): string | null {
  const value = email.trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) && value.length <= 254 ? value : null;
}

/**
 * The only form in which an email is stored: sha256 of the site's salt and the normalized
 * address. The same salt hashes tracked identities and CRM imports, so they can be joined.
 */
export function identityHash(salt: string, email: string): string | null {
  const normalized = normalizeEmail(email);
  return normalized ? createHash("sha256").update(`${salt}:${normalized}`).digest("hex") : null;
}

export const newSalt = () => randomBytes(32).toString("hex");

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";

/** Public site key: "agp_pk_" + 24 random alphanumerics. Not a secret; it only adds events. */
export function newPublicKey(): string {
  const bytes = randomBytes(24);
  return `agp_pk_${[...bytes].map((b) => ALPHABET[b % ALPHABET.length]).join("")}`;
}
