import { Script } from "node:vm";
import { describe, expect, it } from "vitest";
import { attribute, selfReportedAi } from "./attribution";
import { classifyVisit } from "./channel";
import { contactStage, dealStatus, parseContacts, parseDeals, parseWhen } from "./crm-parser";
import { addMoney, buildFunnel } from "./funnel";
import { identityHash, newPublicKey, normalizeEmail } from "./identity";
import { trackerScript } from "./tracker-script";

const site = ["acme.com"];
const visit = (pageUrl: string, referrer: string | null = null) =>
  classifyVisit({ pageUrl, referrer, siteHosts: site });

describe("channel classification", () => {
  it("keeps ads shown inside an AI assistant apart from organic AI traffic", () => {
    expect(visit("https://acme.com/?utm_source=chatgpt.com&utm_medium=cpc", "https://chatgpt.com/")).toMatchObject({
      channel: "ai",
      aiEngine: "ChatGPT Ads",
    });
    expect(visit("https://acme.com/?utm_source=chatgpt&utm_medium=paid_ai")).toMatchObject({
      channel: "ai",
      aiEngine: "ChatGPT Ads",
    });
    expect(visit("https://acme.com/?gclid=abc", "https://www.perplexity.ai/")).toMatchObject({
      aiEngine: "Perplexity Ads",
    });
    // Organic: no paid signal, even with campaign tags.
    expect(visit("https://acme.com/?utm_source=chatgpt.com&utm_campaign=launch")).toMatchObject({
      aiEngine: "ChatGPT",
    });
    // Paid but not from an assistant stays an ordinary paid visit.
    expect(visit("https://acme.com/?utm_source=google&utm_medium=cpc")).toMatchObject({
      channel: "paid",
      aiEngine: null,
    });
  });

  it("recognises AI assistants by referrer or by utm_source", () => {
    expect(visit("https://acme.com/pricing", "https://chatgpt.com/")).toMatchObject({
      channel: "ai",
      aiEngine: "ChatGPT",
      referrerHost: "chatgpt.com",
      landingPath: "/pricing",
    });
    expect(visit("https://acme.com/?utm_source=chatgpt.com")).toMatchObject({ channel: "ai", aiEngine: "ChatGPT" });
    expect(visit("https://acme.com/", "https://www.perplexity.ai/search/x")).toMatchObject({
      channel: "ai",
      aiEngine: "Perplexity",
    });
    expect(visit("https://acme.com/", "https://gemini.google.com/app")).toMatchObject({
      channel: "ai",
      aiEngine: "Gemini",
    });
    expect(visit("https://acme.com/?utm_source=perplexity")).toMatchObject({ channel: "ai", aiEngine: "Perplexity" });
  });

  it("classifies search, social, paid, email, referral and direct", () => {
    // Google AI Overviews arrive as google.com: counted as search (documented blind spot).
    expect(visit("https://acme.com/", "https://www.google.com/").channel).toBe("search");
    expect(visit("https://acme.com/", "https://www.google.co.uk/").channel).toBe("search");
    expect(visit("https://acme.com/", "https://t.co/abc").channel).toBe("social");
    expect(visit("https://acme.com/?gclid=1", "https://www.google.com/").channel).toBe("paid");
    expect(visit("https://acme.com/?utm_source=news&utm_medium=email").channel).toBe("email");
    expect(visit("https://acme.com/", "https://blog.example.org/post").channel).toBe("referral");
    expect(visit("https://acme.com/").channel).toBe("direct");
  });

  it("treats the site's own pages as navigation, not a source", () => {
    expect(visit("https://acme.com/b", "https://www.acme.com/a")).toMatchObject({
      channel: "direct",
      referrerHost: null,
    });
    expect(visit("https://acme.com/b", "https://shop.acme.com/a")).toMatchObject({
      channel: "direct",
      referrerHost: null,
    });
  });
});

const at = (iso: string) => new Date(iso);
const lead = { createdAt: at("2026-11-20T12:00:00Z"), selfReported: null };

describe("attribution model ai-touch-v1", () => {
  it("is direct when the converting visit came from an AI assistant", () => {
    const fact = attribute(
      lead,
      [
        { id: "s1", startedAt: at("2026-11-01T10:00:00Z"), channel: "search", aiEngine: null, landingPath: "/" },
        {
          id: "s2",
          startedAt: at("2026-11-20T11:50:00Z"),
          channel: "ai",
          aiEngine: "ChatGPT",
          landingPath: "/pricing",
        },
      ],
      90,
    );
    expect(fact).toMatchObject({ class: "direct", sessionId: "s2", aiEngine: "ChatGPT", landingPath: "/pricing" });
  });

  it("is assisted when an earlier visit in the window came from AI", () => {
    const fact = attribute(
      lead,
      [
        {
          id: "s1",
          startedAt: at("2026-11-10T10:00:00Z"),
          channel: "ai",
          aiEngine: "Perplexity",
          landingPath: "/compare",
        },
        { id: "s2", startedAt: at("2026-11-20T11:00:00Z"), channel: "search", aiEngine: null, landingPath: "/" },
      ],
      90,
    );
    expect(fact).toMatchObject({ class: "assisted", sessionId: "s1", aiEngine: "Perplexity" });
    expect(fact!.evidence).toContain("converting visit on 2026-11-20 came from search");
  });

  it("ignores AI visits outside the lookback window or after the lead", () => {
    const visits = [
      { id: "old", startedAt: at("2026-07-01T10:00:00Z"), channel: "ai", aiEngine: "ChatGPT", landingPath: "/" },
      { id: "s", startedAt: at("2026-11-19T10:00:00Z"), channel: "direct", aiEngine: null, landingPath: "/" },
      { id: "later", startedAt: at("2026-11-25T10:00:00Z"), channel: "ai", aiEngine: "ChatGPT", landingPath: "/" },
    ];
    expect(attribute(lead, visits, 90)).toBeNull();
    expect(attribute(lead, visits, 180)).toMatchObject({ class: "assisted", sessionId: "old" });
  });

  it("is influenced only when nothing was tracked but the lead names an assistant", () => {
    expect(attribute({ ...lead, selfReported: "Asked ChatGPT for options" }, [], 90)).toMatchObject({
      class: "influenced",
      aiEngine: "ChatGPT",
      sessionId: null,
    });
    expect(attribute({ ...lead, selfReported: "a friend" }, [], 90)).toBeNull();
    expect(selfReportedAi("an AI chatbot")).toEqual({ engine: null });
    expect(selfReportedAi("Google")).toBeNull();
  });
});

describe("CRM exports", () => {
  it("reads a HubSpot contacts export", () => {
    const { rows, problems } = parseContacts(
      [
        "Record ID,First Name,Email,Create Date,Lifecycle Stage,How did you hear about us?",
        "1,Ann,Ann@Example.com,2026-11-20 12:00,Marketing Qualified Lead,ChatGPT",
        "2,Bob,,2026-11-21 09:00,Lead,",
        "3,Cy,cy@example.com,11/22/2026,Customer,",
      ].join("\n"),
    );
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ email: "Ann@Example.com", stage: "qualified", selfReported: "ChatGPT" });
    expect(rows[0]!.createdAt.toISOString()).toBe("2026-11-20T12:00:00.000Z");
    expect(rows[1]).toMatchObject({ stage: "customer" });
    expect(problems).toEqual(["row 3: missing email or create date"]);
  });

  it("reads a deals export with the contact email inside the association column", () => {
    const { rows } = parseDeals(
      [
        "Deal ID,Deal Name,Amount,Deal Stage,Create Date,Close Date,Associated Contact",
        '901,Acme Pro,"$12,000.00",Closed Won,2026-11-21,2026-11-28,Ann Lee (ann@example.com)',
        "902,Acme Team,4500,Appointment Scheduled,2026-11-22,,bob@example.com",
      ].join("\n"),
    );
    expect(rows[0]).toMatchObject({ externalId: "901", email: "ann@example.com", amount: "12000.00", status: "won" });
    expect(rows[0]!.closedAt!.toISOString().slice(0, 10)).toBe("2026-11-28");
    expect(rows[1]).toMatchObject({ status: "open", closedAt: null, currency: null });
  });

  it("maps stages and dates", () => {
    expect(contactStage("salesqualifiedlead")).toBe("qualified");
    expect(contactStage("subscriber")).toBe("lead");
    expect(dealStatus("Closed Lost")).toBe("lost");
    expect(dealStatus("won")).toBe("won");
    expect(parseWhen("2026-11-20T10:00:00+05:30")!.toISOString()).toBe("2026-11-20T04:30:00.000Z");
    expect(parseWhen("nope")).toBeNull();
  });
});

describe("money and funnel", () => {
  it("adds decimals exactly and never across currencies", () => {
    const m = {};
    addMoney(m, "USD", "0.10");
    addMoney(m, "USD", "0.20");
    addMoney(m, "EUR", "5");
    expect(m).toEqual({ USD: "0.30", EUR: "5.00" });
  });

  it("splits leads by class and keeps an all-leads count", () => {
    const funnel = buildFunnel([
      { stage: "lead", factClass: "direct", deals: [{ status: "won", amount: "100.00", currency: "USD" }] },
      { stage: "qualified", factClass: "assisted", deals: [{ status: "open", amount: "50.00", currency: "USD" }] },
      { stage: "lead", factClass: null, deals: [] },
    ]);
    expect(funnel.byClass.direct).toEqual({
      leads: 1,
      qualified: 1,
      wonDeals: 1,
      pipeline: {},
      revenue: { USD: "100.00" },
    });
    expect(funnel.byClass.assisted.pipeline).toEqual({ USD: "50.00" });
    expect(funnel.byClass.influenced.leads).toBe(0);
    expect(funnel.all).toMatchObject({ leads: 3, qualified: 2 });
  });
});

describe("identity and script", () => {
  it("hashes normalized emails with the site salt only", () => {
    expect(normalizeEmail("  Ann@Example.COM ")).toBe("ann@example.com");
    expect(identityHash("s", "ann@example.com")).toBe(identityHash("s", "ANN@example.com "));
    expect(identityHash("s", "ann@example.com")).not.toBe(identityHash("t", "ann@example.com"));
    expect(identityHash("s", "not-an-email")).toBeNull();
    expect(newPublicKey()).toMatch(/^agp_pk_[A-Za-z0-9]{24}$/);
  });

  it("serves syntactically valid JavaScript", () => {
    expect(() => new Script(trackerScript("https://app.example/api/t"))).not.toThrow();
  });

  it("offers only https booking links, opened safely, and counts the click (CNV-02)", () => {
    const js = trackerScript("https://app.example/api/t");
    expect(js).toContain(`url.indexOf("https://") !== 0`);
    expect(js).toContain(`rel='noopener noreferrer'`);
    expect(js).toContain(`n: "meeting_booking"`);
    // The link is set as an attribute, never injected as HTML.
    expect(js).toContain(`book.setAttribute("href", url)`);
  });
});
