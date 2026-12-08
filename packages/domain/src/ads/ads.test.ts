import { describe, expect, it } from "vitest";
import { byCampaign } from "./metrics";
import { recommend } from "./recommendations";
import { parseAdReport, parseDay, toMicros } from "./report-parser";

describe("ad report parsing", () => {
  it("reads a Google Ads export with title lines, currency formatting and a total row", () => {
    const csv = [
      "Campaign report",
      '"November 1, 2026 - November 30, 2026"',
      "Campaign,Day,Impr.,Clicks,Cost,Conversions,Conv. value",
      'Brand search,"Nov 3, 2026","1,204",87,"$1,234.56",4.50,"1,000.00"',
      "Generic,2026-11-04,500,--,0.10,0,0",
      'Total: Account,,"1,704",87,"1,234.66",4.50,"1,000.00"',
    ].join("\n");
    const { rows, problems } = parseAdReport(csv);
    expect(problems).toEqual([]);
    expect(rows).toEqual([
      {
        campaign: "Brand search",
        day: "2026-11-03",
        impressions: 1204,
        clicks: 87,
        costMicros: 1_234_560_000n,
        conversions: "4.50",
        conversionValue: "1000.00",
      },
      {
        campaign: "Generic",
        day: "2026-11-04",
        impressions: 500,
        clicks: 0,
        costMicros: 100_000n,
        conversions: "0",
        conversionValue: "0",
      },
    ]);
  });

  it("reads Meta and LinkedIn column names and reports unreadable lines", () => {
    const meta = parseAdReport(
      "Campaign name,Day,Impressions,Link clicks,Amount spent (USD),Results\nLaunch,2026-11-05,100,5,12.5,1\nBad,someday,1,1,1,0",
    );
    expect(meta.rows).toMatchObject([
      { campaign: "Launch", clicks: 5, costMicros: 12_500_000n, conversions: "1", conversionValue: null },
    ]);
    expect(meta.problems).toEqual(["Line 3: unreadable date or number"]);
    const linkedin = parseAdReport(
      "Campaign Name,Start Date (in UTC),Impressions,Clicks,Total Spent,Conversions\nABM,11/30/2026,10,1,3.00,0",
    );
    expect(linkedin.rows[0]).toMatchObject({ campaign: "ABM", day: "2026-11-30" });
    expect(parseAdReport("Campaign,Impressions\nx,1").problems[0]).toMatch(/No header with a campaign and a day/);
  });

  it("converts money exactly and refuses ambiguous dates", () => {
    expect(toMicros("0.1") + toMicros("0.2")).toBe(toMicros("0.3"));
    expect(parseDay("13/01/2026")).toBeNull();
  });
});

describe("metrics and rules", () => {
  const day = (
    campaign: string,
    d: Partial<{ impressions: number; clicks: number; cost: number; conversions: number }>,
  ) => ({
    campaign,
    day: new Date("2026-11-20"),
    impressions: d.impressions ?? 0,
    clicks: d.clicks ?? 0,
    costMicros: BigInt(Math.round((d.cost ?? 0) * 1_000_000)),
    conversions: d.conversions ?? 0,
    conversionValue: null,
  });

  it("derives CTR, CPC, CPM, CPA and leaves them null without a denominator", () => {
    const { campaigns } = byCampaign([
      day("A", { impressions: 2000, clicks: 40, cost: 100, conversions: 4 }),
      day("B", { cost: 5 }),
    ]);
    expect(campaigns[0]).toMatchObject({ campaign: "A", ctr: 0.02, cpc: 2.5, cpm: 50, cpa: 25, roas: null });
    expect(campaigns[1]).toMatchObject({ campaign: "B", ctr: null, cpc: null, cpa: null });
  });

  it("flags wasted spend, cheap conversions, weak CTR and rising CPA", () => {
    const current = byCampaign([
      day("Waste", { impressions: 5000, clicks: 120, cost: 400, conversions: 0 }),
      day("Winner", { impressions: 8000, clicks: 400, cost: 300, conversions: 30 }),
      day("Dull", { impressions: 20000, clicks: 20, cost: 100, conversions: 10 }),
    ]);
    const previous = byCampaign([day("Dull", { impressions: 20000, clicks: 40, cost: 50, conversions: 10 })]).campaigns;
    const keys = recommend(current, previous, 14).map((r) => r.key);
    expect(keys).toEqual(["fix:Waste", "cpa:Dull", "scale:Winner", "ctr:Dull"]);
  });
});
