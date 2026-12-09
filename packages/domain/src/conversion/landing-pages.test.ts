import { describe, expect, it } from "vitest";
import { buildLandingPages, normalizePath } from "./landing-pages";

describe("landing pages for AI visitors (C1.5)", () => {
  it("credits leads and orders to the landing page and ranks by conversions", () => {
    const rows = buildLandingPages({
      visits: [
        { landingPath: "/blog/best-tees" },
        { landingPath: "/blog/best-tees/" },
        { landingPath: "/blog/best-tees?utm_source=chatgpt" },
        { landingPath: "/products/oversized-tee" },
        { landingPath: "/" },
      ],
      leads: [{ landingPath: "/" }],
      orders: [
        { landingPath: "/products/oversized-tee", currency: "INR", totalMicros: 1_499_000_000n },
        { landingPath: "/products/oversized-tee", currency: "INR", totalMicros: 999_000_000n },
        { landingPath: null, currency: "INR", totalMicros: 1n },
      ],
    });
    expect(rows.map((r) => [r.path, r.visits, r.leads, r.orders])).toEqual([
      ["/products/oversized-tee", 1, 0, 2],
      ["/", 1, 1, 0],
      ["(unknown)", 0, 0, 1],
      ["/blog/best-tees", 3, 0, 0],
    ]);
    expect(rows[0]).toMatchObject({ revenue: { INR: 2_498_000_000n }, conversionRate: 1 });
    expect(rows[3]?.conversionRate).toBe(0);
    expect(rows[2]?.conversionRate).toBeNull();
  });

  it("normalizes paths", () => {
    expect(normalizePath("/a/b/?x=1#top")).toBe("/a/b");
    expect(normalizePath("/")).toBe("/");
    expect(normalizePath(null)).toBe("(unknown)");
  });
});
