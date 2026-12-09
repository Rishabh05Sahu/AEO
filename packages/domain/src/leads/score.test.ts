import { describe, expect, it } from "vitest";
import { scoreLead, type ScoreInput } from "./score";

const lead = (over: Partial<ScoreInput> = {}): ScoreInput => ({
  email: "priya@gmail.com",
  company: null,
  phone: null,
  message: null,
  formName: null,
  pageUrl: "https://acme.com/blog/post",
  aiTouch: "none",
  aiEngine: null,
  status: "new",
  ...over,
});

describe("lead score (CNV-03)", () => {
  it("rates a ChatGPT visitor with a work email on the demo page as hot, with reasons", () => {
    const s = scoreLead(
      lead({
        email: "priya@examplesaas.com",
        company: "Example SaaS",
        pageUrl: "https://acme.com/demo",
        aiTouch: "direct",
        aiEngine: "ChatGPT",
      }),
    );
    expect(s).toMatchObject({ score: 80, temperature: "hot" });
    expect(s.reasons).toEqual([
      "+30 came straight from ChatGPT",
      "+20 work email (examplesaas.com)",
      "+10 gave a company name",
      "+20 asked from a pricing, demo or contact page or form",
    ]);
  });

  it("rates an anonymous free-mail newsletter signup as cold, and spam as zero", () => {
    expect(scoreLead(lead())).toMatchObject({ score: 0, temperature: "cold", reasons: [] });
    expect(scoreLead(lead({ aiTouch: "assisted", phone: "+91 90000 00000", formName: "Newsletter" }))).toMatchObject({
      score: 25,
      temperature: "cold",
    });
    expect(scoreLead(lead({ status: "spam", aiTouch: "direct" }))).toMatchObject({ score: 0, temperature: "cold" });
  });

  it("caps at 100 and survives a bad page URL", () => {
    const s = scoreLead(
      lead({
        email: "a@co.in",
        company: "Co",
        phone: "1",
        message: "We want a quote for 200 seats across three teams.",
        formName: "Book a demo",
        pageUrl: "not a url",
        aiTouch: "direct",
      }),
    );
    expect(s.score).toBe(100);
    expect(s.temperature).toBe("hot");
  });
});
