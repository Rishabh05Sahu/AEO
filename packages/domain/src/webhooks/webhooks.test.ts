import { describe, expect, it } from "vitest";
import { signPayload, verifySignature, WEBHOOK_EVENT_TYPES } from "./events";

describe("webhook signatures", () => {
  const secret = "whsec_test";
  const body = JSON.stringify({ id: "e1", type: "webhook.test" });
  const now = 1_800_000_000_000;

  it("verifies its own signature over the raw body within five minutes", () => {
    const header = signPayload(secret, body, now / 1000);
    expect(header).toMatch(/^t=1800000000,v1=[0-9a-f]{64}$/);
    expect(verifySignature(secret, body, header, now + 299_000)).toBe(true);
  });

  it("rejects tampering, wrong secrets, stale timestamps and junk", () => {
    const header = signPayload(secret, body, now / 1000);
    expect(verifySignature(secret, body.replace("e1", "e2"), header, now)).toBe(false);
    expect(verifySignature("whsec_other", body, header, now)).toBe(false);
    expect(verifySignature(secret, body, header, now + 301_000)).toBe(false);
    expect(verifySignature(secret, body, "garbage", now)).toBe(false);
    expect(verifySignature(secret, body, null, now)).toBe(false);
  });

  it("covers every in-app alert plus a test event", () => {
    expect(WEBHOOK_EVENT_TYPES).toContain("visibility.brand_lost");
    expect(WEBHOOK_EVENT_TYPES).toContain("opportunity.new");
    expect(WEBHOOK_EVENT_TYPES.at(-1)).toBe("webhook.test");
  });
});
