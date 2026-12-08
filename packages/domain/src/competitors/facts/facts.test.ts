import { describe, expect, it } from "vitest";
import { buildIntegrationMatrix } from "./integration-matrix";
import { diffFacts, factKey, verifyFacts } from "./verify-facts";

const lines = [
  "Features",
  "Funnel analysis",
  "SAML single sign-on for enterprise",
  "Works with Salesforce and HubSpot",
  "Ok",
];

describe("verifyFacts", () => {
  it("keeps facts named in their cited line, once each, within limits", () => {
    const { facts, dropped } = verifyFacts(lines, [
      { kind: "feature", line: 2, name: "Funnel analysis" },
      { kind: "feature", line: 3, name: "SAML single sign-on" },
      { kind: "integration", line: 4, name: "Salesforce" },
      { kind: "integration", line: 4, name: "HubSpot" },
      { kind: "integration", line: 4, name: "salesforce" },
      { kind: "integration", line: 4, name: "Segment" },
      { kind: "feature", line: 5, name: "Ok" },
      { kind: "feature", line: 99, name: "Funnels" },
      { kind: "integration", line: 2, name: "Funnel" },
    ]);
    expect(facts.map((f) => [f.kind, f.name, f.line])).toEqual([
      ["feature", "Funnel analysis", 2],
      ["feature", "SAML single sign-on", 3],
      ["integration", "Salesforce", 4],
      ["integration", "HubSpot", 4],
      ["integration", "Funnel", 2],
    ]);
    expect(dropped).toBe(4);
  });
});

describe("diffFacts", () => {
  it("compares by kind and normalized name", () => {
    const before = verifyFacts(lines, [
      { kind: "feature", line: 2, name: "Funnel analysis" },
      { kind: "integration", line: 4, name: "HubSpot" },
    ]).facts;
    const after = verifyFacts(
      ["x", "funnel  analysis", "x", "Works with Salesforce"],
      [
        { kind: "feature", line: 2, name: "funnel  analysis" },
        { kind: "integration", line: 4, name: "Salesforce" },
      ],
    ).facts;
    expect(diffFacts(before, after)).toEqual([
      { kind: "integration", change: "added", name: "Salesforce" },
      { kind: "integration", change: "removed", name: "HubSpot" },
    ]);
    expect(factKey("Sales-force")).toBe("sales force");
  });
});

describe("buildIntegrationMatrix", () => {
  const fact = (name: string) => ({ kind: "integration", name, key: factKey(name), line: 1 });
  it("lists integrations across extracted competitors, most shared first", () => {
    const matrix = buildIntegrationMatrix([
      {
        competitorId: "r",
        competitorName: "Rival",
        extraction: { status: "extracted", facts: [fact("Salesforce"), fact("Slack")] },
      },
      {
        competitorId: "s",
        competitorName: "Stellar",
        extraction: { status: "extracted", facts: [fact("salesforce")] },
      },
      { competitorId: "n", competitorName: "Nimbus", extraction: { status: "failed", facts: [] } },
    ]);
    expect(matrix.competitors.map((c) => c.name)).toEqual(["Rival", "Stellar"]);
    expect(matrix.rows.map((r) => [r.name, Object.keys(r.present).sort()])).toEqual([
      ["Salesforce", ["r", "s"]],
      ["Slack", ["r"]],
    ]);
  });
});
