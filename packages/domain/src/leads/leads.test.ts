import { Script } from "node:vm";
import { describe, expect, it } from "vitest";
import { trackerScript } from "../revenue/tracker-script";
import { pagePath, sanitizeFields } from "./sanitize";

describe("lead field sanitizing", () => {
  it("drops credential, payment and id fields and keeps plain answers", () => {
    expect(
      sanitizeFields({
        budget: "5000",
        Password: "x",
        user_pwd: "x",
        card_number: "4242",
        cvv: "1",
        csrf_token: "t",
        aadhaar_no: "1",
        pan_number: "1",
        passport: "1",
        nested: { a: 1 },
        newsletter: true,
        seats: 12,
        empty: "  ",
      }),
    ).toEqual({ budget: "5000", newsletter: "true", seats: "12" });
  });

  it("keeps at most 20 fields of 500 characters", () => {
    const many = Object.fromEntries(Array.from({ length: 30 }, (_, i) => [`f${i}`, "x".repeat(600)]));
    const kept = sanitizeFields(many);
    expect(Object.keys(kept)).toHaveLength(20);
    expect(kept.f0).toHaveLength(500);
  });

  it("shows only the path of a page, never its query string", () => {
    expect(pagePath("https://acme.com/contact?email=a@b.c")).toBe("/contact");
  });

  it("serves a tracker that compiles and points leads at /api/leads", () => {
    const script = trackerScript("https://app.example/api/t");
    expect(() => new Script(script)).not.toThrow();
    expect(script).toContain('"https://app.example/api/leads"');
  });
});
