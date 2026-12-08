import { describe, expect, it } from "vitest";
import { verifyJudgements } from "./verify-judgements";

// Segments: [1] Acme Pro costs $59 per month. [2] It includes SSO and audit logs. [3] Rival Pro costs $49 per month.
const answer = "Acme Pro costs $59 per month. It includes SSO and audit logs.\nRival Pro costs $49 per month.";
const brand = { names: ["Acme"], competitorNames: [["Rival"]] };
const claims = new Map([
  ["C1", { type: "pricing", text: "Acme Pro costs $49 per month, billed annually." }],
  ["C2", { type: "feature", text: "Acme Pro includes SAML single sign-on." }],
]);

describe("verifyJudgements", () => {
  it("keeps a pricing contradiction stating a different number, and a feature support", () => {
    const { findings, dropped } = verifyJudgements(answer, brand, claims, [
      { claimId: "C1", verdict: "contradicts", evidence: [1] },
      { claimId: "C2", verdict: "supports", evidence: [2] },
    ]);
    expect(findings).toEqual([
      { claimId: "C1", verdict: "contradicts", excerpt: "Acme Pro costs $59 per month." },
      { claimId: "C2", verdict: "supports", excerpt: "It includes SSO and audit logs." },
    ]);
    expect(dropped).toBe(0);
  });

  it("drops contradictions without a differing number, statements about other companies and bad citations", () => {
    const { findings, dropped } = verifyJudgements(answer, brand, claims, [
      // The segment about Rival states $49: it is not about Acme.
      { claimId: "C1", verdict: "supports", evidence: [3] },
      // "It includes SSO" has no number: cannot contradict a pricing claim.
      { claimId: "C1", verdict: "contradicts", evidence: [2] },
      { claimId: "C9", verdict: "contradicts", evidence: [1] },
      { claimId: "C1", verdict: "contradicts", evidence: [7] },
      { claimId: "C1", verdict: "contradicts", evidence: [] },
    ]);
    expect(findings).toEqual([]);
    expect(dropped).toBe(5);
  });

  it("drops a support whose numbers disagree with the claim, and duplicates", () => {
    const { findings, dropped } = verifyJudgements(answer, brand, claims, [
      { claimId: "C1", verdict: "supports", evidence: [1] },
      { claimId: "C1", verdict: "contradicts", evidence: [1] },
      { claimId: "C1", verdict: "contradicts", evidence: [1] },
    ]);
    expect(findings.map((f) => f.verdict)).toEqual(["contradicts"]);
    expect(dropped).toBe(2);
  });

  it("accepts a pricing contradiction by kind of price (free vs paid) without a number", () => {
    const listAnswer = [
      "### 2. Acme",
      "Free Tier Available: Good for initial exploration.",
      "### 3. Rival",
      "Paid plans only.",
    ].join("\n");
    const pricing = new Map([
      ["C1", { type: "pricing", text: "Acme has no free plan; plans start at $99 per month." }],
    ]);
    const { findings } = verifyJudgements(listAnswer, brand, pricing, [
      { claimId: "C1", verdict: "contradicts", evidence: [2] },
    ]);
    expect(findings).toEqual([
      { claimId: "C1", verdict: "contradicts", excerpt: "Free Tier Available: Good for initial exploration." },
    ]);
  });
});
