import { describe, expect, it } from "vitest";
import { classifyGa4, pickGa4Property } from "./analytics";

const hosts = ["snitch.com"];

describe("GA4 sources (A13)", () => {
  it("classifies GA4 source and medium with the shared channel rules", () => {
    expect(classifyGa4({ source: "chatgpt.com", medium: "referral" }, hosts)).toMatchObject({
      channel: "ai",
      aiEngine: "ChatGPT",
    });
    expect(classifyGa4({ source: "chatgpt.com", medium: "(not set)" }, hosts)).toMatchObject({
      channel: "ai",
      aiEngine: "ChatGPT",
    });
    expect(classifyGa4({ source: "perplexity.ai", medium: "referral" }, hosts)).toMatchObject({
      aiEngine: "Perplexity",
    });
    expect(classifyGa4({ source: "chatgpt.com", medium: "cpc" }, hosts)).toMatchObject({ aiEngine: "ChatGPT Ads" });
    expect(classifyGa4({ source: "(direct)", medium: "(none)" }, hosts)).toMatchObject({
      channel: "direct",
      aiEngine: null,
    });
    expect(classifyGa4({ source: "google", medium: "organic" }, hosts).channel).not.toBe("ai");
  });

  it("chooses the property named after the brand, else the only one", () => {
    const props = [
      { id: "properties/1", name: "Agency › Other client" },
      { id: "properties/2", name: "Agency › snitch.com - GA4" },
    ];
    expect(pickGa4Property(props, ["snitch.com", "Snitch"])).toBe("properties/2");
    expect(pickGa4Property([props[0]!], ["acme.com"])).toBe("properties/1");
    expect(pickGa4Property(props, ["acme.com", "Acme"])).toBeNull();
  });
});
