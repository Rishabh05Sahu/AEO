import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

/**
 * Encryption of stored third-party credentials (CMS application passwords, later API tokens).
 * AES-256-GCM with a key from SECRETS_ENCRYPTION_KEY (32 bytes, base64). The ciphertext is bound
 * to a context string (e.g. the organization id), so a value copied to another tenant's row does
 * not decrypt. Fails closed: without a valid key nothing is encrypted or decrypted.
 */

const VERSION = "v1";

export class SecretsUnavailableError extends Error {
  override readonly name = "SecretsUnavailableError";
}

function loadKey(raw = process.env.SECRETS_ENCRYPTION_KEY): Buffer {
  const key = raw ? Buffer.from(raw, "base64") : Buffer.alloc(0);
  if (key.length !== 32) {
    throw new SecretsUnavailableError("SECRETS_ENCRYPTION_KEY must be 32 random bytes, base64-encoded");
  }
  return key;
}

/** Whether credentials can be stored in this environment. */
export function secretsConfigured(): boolean {
  try {
    loadKey();
    return true;
  } catch {
    return false;
  }
}

export function encryptSecret(plaintext: string, context: string, rawKey?: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", loadKey(rawKey), iv);
  cipher.setAAD(Buffer.from(context, "utf8"));
  const ciphertext = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  return [VERSION, iv, cipher.getAuthTag(), ciphertext]
    .map((part) => (typeof part === "string" ? part : part.toString("base64")))
    .join(":");
}

export function decryptSecret(sealed: string, context: string, rawKey?: string): string {
  const [version, iv, tag, ciphertext] = sealed.split(":");
  if (version !== VERSION || !iv || !tag || ciphertext === undefined)
    throw new SecretsUnavailableError("Unknown secret format");
  const decipher = createDecipheriv("aes-256-gcm", loadKey(rawKey), Buffer.from(iv, "base64"));
  decipher.setAAD(Buffer.from(context, "utf8"));
  decipher.setAuthTag(Buffer.from(tag, "base64"));
  return Buffer.concat([decipher.update(Buffer.from(ciphertext, "base64")), decipher.final()]).toString("utf8");
}
