import { describe, expect, it } from "vitest";
import { buildResultRows, toCsv } from "./datasets";

describe("BI export datasets (A14)", () => {
  it("neutralizes spreadsheet formulas but keeps negative numbers", () => {
    expect(toCsv(["a", "b", "c"], [["=HYPERLINK(1)", "-12.50", 'say "hi", ok']])).toBe(
      'a,b,c\r\n\'=HYPERLINK(1),-12.50,"say ""hi"", ok"\r\n',
    );
    expect(toCsv(["x"], [["@SUM(A1)"], ["+1"]])).toBe("x\r\n'@SUM(A1)\r\n'+1\r\n");
  });

  it("keeps leads and visits on one row and never adds currencies together", () => {
    const at = new Date("2026-12-01T10:00:00Z");
    const rows = buildResultRows("Acme", {
      visits: [{ startedAt: at, channel: "ai", aiEngine: "Perplexity" }],
      leads: [{ createdAt: at, channel: "ai", aiEngine: "Perplexity" }],
      orders: [
        { orderedAt: at, channel: "ai", aiEngine: "Perplexity", currency: "USD", totalMicros: 1_005_000n },
        { orderedAt: at, channel: "ai", aiEngine: "Perplexity", currency: "USD", totalMicros: 2_000_000n },
      ],
    });
    expect(rows).toEqual([["2026-12-01", "Acme", "ai", "Perplexity", "1", "1", "2", "3.00", "USD"]]);
  });
});
