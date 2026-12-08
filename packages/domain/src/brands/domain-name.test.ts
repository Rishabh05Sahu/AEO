import { describe, expect, it } from "vitest";
import { normalizeDomain } from "./domain-name";

describe("normalizeDomain", () => {
  it.each([
    ["acme.com", "acme.com"],
    ["https://www.Acme.com/pricing?x=1", "acme.com"],
    ["http://app.acme.co.uk:8080", "app.acme.co.uk"],
    ["  ACME.io.  ", "acme.io"],
  ])("normalizes %s", (input, expected) => {
    expect(normalizeDomain(input)).toBe(expected);
  });

  it.each(["", "localhost", "192.168.0.1", "not a domain", "https://", "acme"])("rejects %s", (input) => {
    expect(normalizeDomain(input)).toBeNull();
  });
});
