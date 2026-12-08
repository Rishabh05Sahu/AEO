import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { paddleConfig, verifyPaddleSignature } from "./paddle";
import { planForTag } from "./plans";

describe("Paddle webhook signatures", () => {
  const secret = "pdl_ntfset_test_secret";
  const body = '{"event_id":"evt_1"}';
  const now = 1_800_000_000_000;
  const sign = (ts: number, s = secret) => createHmac("sha256", s).update(`${ts}:${body}`).digest("hex");

  it("accepts ts;h1 over '<ts>:<raw body>' within five minutes", () => {
    const ts = now / 1000;
    expect(verifyPaddleSignature(body, `ts=${ts};h1=${sign(ts)}`, secret, now)).toBe(true);
    expect(verifyPaddleSignature(body, `ts=${ts};h1=${sign(ts)}`, secret, now + 299_000)).toBe(true);
  });

  it("rejects wrong secrets, tampered bodies, stale or missing headers", () => {
    const ts = now / 1000;
    expect(verifyPaddleSignature(body, `ts=${ts};h1=${sign(ts, "other")}`, secret, now)).toBe(false);
    expect(verifyPaddleSignature(body.replace("1", "2"), `ts=${ts};h1=${sign(ts)}`, secret, now)).toBe(false);
    expect(verifyPaddleSignature(body, `ts=${ts};h1=${sign(ts)}`, secret, now + 301_000)).toBe(false);
    expect(verifyPaddleSignature(body, null, secret, now)).toBe(false);
  });
});

describe("Paddle configuration and plans", () => {
  it("chooses sandbox or live from the key", () => {
    expect(paddleConfig({ PADDLE_API_KEY: "pdl_sdbx_apikey_x" })).toMatchObject({ sandbox: true, clientToken: null });
    expect(paddleConfig({ PADDLE_API_KEY: "pdl_live_apikey_x", PADDLE_CLIENT_TOKEN: "live_abc" })).toMatchObject({
      sandbox: false,
      clientToken: "live_abc",
    });
    expect(paddleConfig({})).toBeNull();
  });

  it("maps a price's custom_data.agpPlan to a paid plan", () => {
    expect(planForTag("growth")).toBe("growth");
    expect(planForTag("free")).toBeNull();
    expect(planForTag(undefined)).toBeNull();
  });
});
