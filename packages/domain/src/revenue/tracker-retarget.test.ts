import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { trackerScript } from "./tracker-script";

/** Runs the tracking script against a minimal page and returns the pixel calls it made. */
function run(opts: { referrer?: string; search?: string; retarget?: boolean; dnt?: boolean }) {
  const calls: unknown[][] = [];
  const noop = () => undefined;
  const script = {
    getAttribute: (name: string) => (name === "data-key" ? "agp_pk_test" : null),
    hasAttribute: (name: string) => name === "data-meta-retarget" && opts.retarget !== false,
  };
  const window: Record<string, unknown> = { fbq: (...args: unknown[]) => calls.push(args), addEventListener: noop };
  const context = {
    window,
    document: {
      currentScript: script,
      referrer: opts.referrer ?? "",
      readyState: "complete",
      addEventListener: noop,
      querySelectorAll: () => [],
    },
    location: { href: `https://www.acme.com/${opts.search ?? ""}`, search: opts.search ?? "" },
    navigator: { doNotTrack: opts.dnt ? "1" : null, sendBeacon: () => true },
    localStorage: { getItem: () => "visitor-0001", setItem: noop },
    history: { pushState: noop, replaceState: noop },
    crypto: undefined,
    Blob: class {},
    URL,
    URLSearchParams,
    setTimeout: noop,
    fetch: () => Promise.resolve({ ok: false }),
  };
  runInNewContext(trackerScript("https://app.test/api/t"), context);
  return calls;
}

describe("AI-visitor retargeting event (C2.6)", () => {
  it("fires AIAssistantVisit for AI referrers and AI utm sources", () => {
    expect(run({ referrer: "https://chatgpt.com/" })).toEqual([
      ["trackCustom", "AIAssistantVisit", { assistant: "ChatGPT" }],
    ]);
    expect(run({ referrer: "https://www.perplexity.ai/search" })[0]?.[2]).toEqual({ assistant: "Perplexity" });
    expect(run({ search: "?utm_source=chatgpt.com" })[0]?.[2]).toEqual({ assistant: "ChatGPT" });
    expect(run({ search: "?utm_source=claude" })[0]?.[2]).toEqual({ assistant: "Claude" });
  });

  it("stays silent for other visits, without the opt-in attribute, and under Do Not Track", () => {
    expect(run({ referrer: "https://www.google.com/" })).toEqual([]);
    expect(run({ search: "?utm_source=chatgptx" })).toEqual([]);
    expect(run({ referrer: "https://chatgpt.com/", retarget: false })).toEqual([]);
    expect(run({ referrer: "https://chatgpt.com/", dnt: true })).toEqual([]);
    // "perplexityxai" is not "perplexity.ai": the dot in the suffix rule is literal.
    expect(run({ search: "?utm_source=perplexityxai" })).toEqual([]);
    expect(run({ search: "?utm_source=perplexity.ai" })[0]?.[2]).toEqual({ assistant: "Perplexity" });
  });
});
