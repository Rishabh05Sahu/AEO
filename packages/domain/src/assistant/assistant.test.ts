import { describe, expect, it } from "vitest";
import { FALLBACK_REPLY, verifyReply } from "./verify-reply";

const evidence = [
  { id: "C1", text: "Acme states: The Team plan costs $1,499 per month" },
  { id: "B1", text: "Acme describes itself as: analytics for shops" },
];

describe("assistant reply verification", () => {
  it("keeps supported numbers, even formatted differently, and drops unknown cites", () => {
    expect(
      verifyReply({ reply: "The Team plan is $1499 a month.", cites: ["C1", "X9"], offerContact: false }, evidence),
    ).toEqual({
      reply: "The Team plan is $1499 a month.",
      cites: ["C1"],
      offerContact: false,
      replaced: false,
    });
  });

  it("replaces a reply that states a number not in the evidence", () => {
    const result = verifyReply({ reply: "Save 30% today!", cites: ["C1"], offerContact: false }, evidence);
    expect(result).toEqual({ reply: FALLBACK_REPLY, cites: [], offerContact: true, replaced: true });
  });

  it("strips links and markdown and caps the length", () => {
    const result = verifyReply(
      {
        reply: `**Analytics** for shops, see https://evil.test/x and www.evil.test ${"a".repeat(900)}`,
        cites: [],
        offerContact: false,
      },
      evidence,
    );
    expect(result.reply).not.toMatch(/https?:|www\.|\*/);
    expect(result.reply.length).toBeLessThanOrEqual(800);
  });
});
