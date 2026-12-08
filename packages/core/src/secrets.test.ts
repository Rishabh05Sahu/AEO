import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { decryptSecret, encryptSecret, SecretsUnavailableError } from "./secrets";

const key = randomBytes(32).toString("base64");

describe("secrets", () => {
  it("round-trips and never contains the plaintext", () => {
    const sealed = encryptSecret("abcd efgh ijkl", "org-1", key);
    expect(sealed).not.toContain("abcd");
    expect(decryptSecret(sealed, "org-1", key)).toBe("abcd efgh ijkl");
    expect(encryptSecret("abcd efgh ijkl", "org-1", key)).not.toBe(sealed);
  });

  it("refuses another context, another key, tampering and a missing key", () => {
    const sealed = encryptSecret("secret", "org-1", key);
    expect(() => decryptSecret(sealed, "org-2", key)).toThrow();
    expect(() => decryptSecret(sealed, "org-1", randomBytes(32).toString("base64"))).toThrow();
    const parts = sealed.split(":");
    parts[3] = Buffer.from("tampered").toString("base64");
    expect(() => decryptSecret(parts.join(":"), "org-1", key)).toThrow();
    expect(() => encryptSecret("x", "org-1", "c2hvcnQ=")).toThrow(SecretsUnavailableError);
  });
});
