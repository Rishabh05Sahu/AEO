import { createHash, createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  capiEvent,
  currencyDecimals,
  decimalToMicros,
  hashedUserData,
  insightToDay,
  leadgenFields,
  microsToMinorUnits,
  verifyMetaSignature,
} from "./mapping";
import { redact } from "./graph";
import { metaInstallUrl } from "./oauth";

describe("Meta mapping", () => {
  it("converts decimal spend to exact micros and budgets to minor units per currency", () => {
    expect(decimalToMicros("1234.56")).toBe(1_234_560_000n);
    expect(decimalToMicros("0.0000009")).toBe(0n);
    expect(decimalToMicros("7")).toBe(7_000_000n);
    expect(() => decimalToMicros("1e5")).toThrow();
    expect(currencyDecimals("INR")).toBe(2);
    expect(currencyDecimals("JPY")).toBe(0);
    expect(microsToMinorUnits(1_500_000_000n, "INR")).toBe(150_000n);
    expect(microsToMinorUnits(1_500_000_000n, "JPY")).toBe(1500n);
  });

  it("counts aggregated conversions once and keeps purchase value", () => {
    expect(
      insightToDay({
        campaign_name: " Spring ",
        date_start: "2026-12-01",
        spend: "10.5",
        impressions: "100",
        clicks: "7",
        actions: [
          { action_type: "lead", value: "2" },
          { action_type: "offsite_conversion.fb_pixel_lead", value: "2" },
          { action_type: "purchase", value: "1" },
        ],
        action_values: [{ action_type: "purchase", value: "99.9" }],
      }),
    ).toEqual({
      campaign: "Spring",
      day: "2026-12-01",
      impressions: 100,
      clicks: 7,
      costMicros: 10_500_000n,
      conversions: "3.00",
      conversionValue: "99.90",
    });
  });

  it("hashes normalized user data and never includes raw values", () => {
    const data = hashedUserData({ email: " Ann@Example.COM ", phone: "+91 98765-43210", name: "Ann Lee Smith" });
    const sha = (v: string) => createHash("sha256").update(v).digest("hex");
    expect(data.em).toEqual([sha("ann@example.com")]);
    expect(data.ph).toEqual([sha("919876543210")]);
    expect(data.ln).toEqual([sha("lee smith")]);
    const event = capiEvent(
      "Lead",
      { id: "L1", email: "a@b.co", phone: null, name: null, pageUrl: "https://x/y", createdAt: new Date(0) },
      new Date(),
    );
    expect(event).toMatchObject({
      event_id: "L1:Lead",
      action_source: "website",
      event_time: 0,
      event_source_url: "https://x/y",
    });
  });

  it("verifies webhook signatures and parses lead form fields", () => {
    const body = '{"object":"page"}';
    const good = `sha256=${createHmac("sha256", "s3cret").update(body).digest("hex")}`;
    expect(verifyMetaSignature(body, good, "s3cret")).toBe(true);
    expect(verifyMetaSignature(body, good, "other")).toBe(false);
    expect(verifyMetaSignature(body, null, "s3cret")).toBe(false);
    expect(
      leadgenFields([
        { name: "EMAIL", values: ["x@y.z"] },
        { name: "first_name", values: ["Ann"] },
        { name: "last_name", values: ["Lee"] },
        { name: "city", values: ["Pune"] },
      ]),
    ).toEqual({ email: "x@y.z", name: "Ann Lee", phone: null, company: null, extra: { city: "Pune" } });
  });

  it("redacts tokens from text", () => {
    expect(redact("https://g/x?access_token=EAAabc&y=1 EAAAbcdefghijklmnopqrstuvwxyz")).toBe(
      "https://g/x?access_token=REDACTED&y=1 EAA…",
    );
  });
});

describe("Meta login URL", () => {
  it("uses the login configuration when set, otherwise the scope list", () => {
    const input = { appId: "1", redirectUri: "https://app.test/cb", state: "s" };
    const withConfig = new URL(metaInstallUrl(input, { META_LOGIN_CONFIG_ID: "777" }));
    expect(withConfig.searchParams.get("config_id")).toBe("777");
    expect(withConfig.searchParams.get("scope")).toBeNull();
    expect(new URL(metaInstallUrl(input, {})).searchParams.get("scope")).toContain("ads_read");
  });
});
