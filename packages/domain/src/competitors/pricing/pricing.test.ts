import { describe, expect, it } from "vitest";
import { describePricingChange, diffPricing } from "./diff-pricing";
import { parsePrice } from "./parse-price";
import { verifyPlans } from "./verify-plans";

describe("parsePrice", () => {
  it.each([
    ["$49/month", { kind: "paid", amount: 49, currency: "USD", period: "month", perUnit: null }],
    ["$1,200 per year", { kind: "paid", amount: 1200, currency: "USD", period: "year", perUnit: null }],
    [
      "€9.99 /user/mo billed monthly",
      { kind: "paid", amount: 9.99, currency: "EUR", period: "month", perUnit: "user" },
    ],
    ["Starts at $0", { kind: "free", amount: 0, currency: "USD", period: null, perUnit: null }],
    ["£25 per seat, billed annually", { kind: "paid", amount: 25, currency: "GBP", period: "year", perUnit: "seat" }],
    ["$2k/mo", { kind: "paid", amount: 2000, currency: "USD", period: "month", perUnit: null }],
    ["Free forever", { kind: "free", amount: 0, currency: null, period: null, perUnit: null }],
    ["Contact sales", { kind: "custom", amount: null, currency: null, period: null, perUnit: null }],
    ["Unlimited events", { kind: "unknown", amount: null, currency: null, period: null, perUnit: null }],
  ])("reads %s", (line, expected) => {
    expect(parsePrice(line)).toEqual(expected);
  });
});

describe("verifyPlans", () => {
  const lines = [
    "Pricing",
    "Free",
    "$0 forever",
    "Pro",
    "Everything in Free",
    "$49/month",
    "Enterprise",
    "Talk to sales",
  ];

  it("keeps cited plans whose names are on the page and reads prices from the cited lines", () => {
    const { plans, dropped } = verifyPlans(lines, [
      { name: "Free", nameLine: 2, priceLines: [3] },
      { name: "Pro", nameLine: 4, priceLines: [5, 6] },
      { name: "Enterprise", nameLine: 7, priceLines: [8] },
      { name: "Business", nameLine: 7, priceLines: [8] },
      { name: "Pro", nameLine: 4, priceLines: [6] },
      { name: "Team", nameLine: 99, priceLines: [] },
    ]);
    expect(plans.map((p) => [p.name, p.priceText, p.price.kind, p.evidenceLines])).toEqual([
      ["Free", "$0 forever", "free", [2, 3]],
      ["Pro", "$49/month", "paid", [4, 6]],
      ["Enterprise", "Talk to sales", "custom", [7, 8]],
    ]);
    expect(dropped).toBe(3);
  });

  it("keeps a plan repeated in a comparison table once, preferring the citation with a price", () => {
    const table = [
      "Growth",
      "Everything",
      "Growth Plan",
      "$28/month",
      "Enterprise",
      "Enterprise Plan",
      "Contact sales",
    ];
    const { plans, dropped } = verifyPlans(table, [
      { name: "Growth", nameLine: 1, priceLines: [2] },
      { name: "Growth Plan", nameLine: 3, priceLines: [4] },
      { name: "Enterprise", nameLine: 5, priceLines: [7] },
      { name: "Enterprise Plan", nameLine: 6, priceLines: [7] },
    ]);
    expect(plans.map((p) => [p.name, p.priceText])).toEqual([
      ["Growth", "$28/month"],
      ["Enterprise", "Contact sales"],
    ]);
    expect(dropped).toBe(2);
  });

  it("drops an over-long plan name instead of failing", () => {
    const name = "Plan ".repeat(30);
    expect(verifyPlans([name], [{ name, nameLine: 1, priceLines: [] }])).toEqual({ plans: [], dropped: 1 });
  });

  it("keeps a plan without a stated price as unknown", () => {
    const { plans } = verifyPlans(lines, [{ name: "Pro", nameLine: 4, priceLines: [5] }]);
    expect(plans[0]).toMatchObject({ priceText: null, price: { kind: "unknown" }, evidenceLines: [4] });
  });
});

describe("diffPricing", () => {
  const plan = (name: string, priceText: string) => ({ name, priceText, price: parsePrice(priceText) });

  it("finds added and removed plans and real price changes, ignoring rewording", () => {
    const before = [plan("Free", "$0"), plan("Pro", "$49/month"), plan("Team", "$99/month")];
    const after = [plan("Free", "Free forever"), plan("pro", "$59 per month"), plan("Business", "Contact sales")];
    const entries = diffPricing(before, after);
    expect(entries.map((e) => [e.kind, e.planName])).toEqual([
      ["price_changed", "pro"],
      ["plan_added", "Business"],
      ["plan_removed", "Team"],
    ]);
    expect(describePricingChange(entries[0]!)).toBe('"pro" price changed from "$49/month" to "$59 per month"');
  });
});
