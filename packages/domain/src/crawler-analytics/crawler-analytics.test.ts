import { describe, expect, it } from "vitest";
import { aiReferralSource, crawlerFor } from "./classify";
import { inRanges, parseCidr, parseIp, parseRangeFile } from "./ip-ranges";
import { parseLogLine, parseLogTime } from "./log-line";

describe("parseLogLine", () => {
  it("parses combined format and strips query strings", () => {
    const line =
      '203.0.113.9 - - [01/Dec/2026:10:15:32 +0530] "GET /pricing?email=a@b.com HTTP/1.1" 200 5120 "https://chatgpt.com/" "Mozilla/5.0"';
    expect(parseLogLine(line)).toEqual({
      ip: "203.0.113.9",
      time: new Date("2026-12-01T04:45:32Z"),
      method: "GET",
      path: "/pricing",
      status: 200,
      referrer: "https://chatgpt.com/",
      userAgent: "Mozilla/5.0",
    });
  });

  it("handles absolute targets, missing referrers and rejects other formats", () => {
    const line =
      '2001:db8::1 - - [01/Dec/2026:10:15:32 +0000] "GET http://acme.com/docs HTTP/1.1" 404 0 "-" "GPTBot/1.2"';
    expect(parseLogLine(line)).toMatchObject({ path: "/docs", status: 404, referrer: null, userAgent: "GPTBot/1.2" });
    expect(parseLogLine('{"ip":"1.2.3.4"}')).toBeNull();
    expect(parseLogTime("31/Foo/2026:00:00:00 +0000")).toBeNull();
  });
});

describe("classification", () => {
  it("identifies AI crawlers by user-agent token, preferring the longest token", () => {
    expect(crawlerFor("Mozilla/5.0 AppleWebKit (compatible; GPTBot/1.2; +https://openai.com/gptbot)")?.token).toBe(
      "GPTBot",
    );
    expect(crawlerFor("Mozilla/5.0 (compatible; Perplexity-User/1.0)")?.token).toBe("Perplexity-User");
    expect(crawlerFor("Mozilla/5.0 (Windows NT 10.0) Chrome/130")).toBeNull();
  });

  it("counts AI referrals only for human visits", () => {
    expect(aiReferralSource("https://chatgpt.com/c/123", "Mozilla/5.0 Chrome/130")).toBe("ChatGPT");
    expect(aiReferralSource("https://www.perplexity.ai/search?q=x", "Mozilla/5.0")).toBe("Perplexity");
    expect(aiReferralSource("https://notchatgpt.com/", "Mozilla/5.0")).toBeNull();
    expect(aiReferralSource("https://chatgpt.com/", "ChatGPT-User/1.0")).toBeNull();
    expect(aiReferralSource("https://chatgpt.com/", "python-requests/2.31")).toBeNull();
    expect(aiReferralSource(null, "Mozilla/5.0")).toBeNull();
  });
});

describe("IP ranges", () => {
  const ranges = parseRangeFile({
    prefixes: [{ ipv4Prefix: "132.196.86.0/24" }, { ipv6Prefix: "2001:4860:4801:10::/64" }, { ipv4Prefix: "bad" }],
  });

  it("matches IPv4, IPv6 and IPv4-mapped addresses against CIDRs", () => {
    expect(ranges).toHaveLength(2);
    expect(inRanges("132.196.86.42", ranges)).toBe(true);
    expect(inRanges("132.196.87.1", ranges)).toBe(false);
    expect(inRanges("::ffff:132.196.86.1", ranges)).toBe(true);
    expect(inRanges("2001:4860:4801:10:abcd::1", ranges)).toBe(true);
    expect(inRanges("2001:4860:4801:11::1", ranges)).toBe(false);
    expect(inRanges("not-an-ip", ranges)).toBe(false);
  });

  it("parses edge cases", () => {
    expect(parseIp("::1")).toEqual({ version: 6, value: 1n });
    expect(parseCidr("10.0.0.0/33")).toBeNull();
    expect(parseCidr("0.0.0.0/0")).toEqual({ version: 4, base: 0n, bits: 0 });
  });
});
