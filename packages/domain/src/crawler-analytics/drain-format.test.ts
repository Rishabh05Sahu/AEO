import { describe, expect, it } from "vitest";
import { isAiRelevant, parseDrainBody, toCombinedLine } from "./drain-format";
import { parseLogLine } from "./log-line";

const GPTBOT = "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; GPTBot/1.2; +https://openai.com/gptbot";
const HUMAN = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/130.0 Safari/537.36";

describe("log drain formats (A8)", () => {
  it("reads Vercel, Cloudflare and generic JSON records", () => {
    const vercel = JSON.stringify([
      {
        timestamp: 1765274400000,
        proxy: {
          timestamp: 1765274400000,
          method: "GET",
          path: "/pricing?utm=x",
          statusCode: 200,
          userAgent: [GPTBOT],
          referer: "",
          clientIp: "20.15.240.1",
        },
      },
    ]);
    const cloudflare = [
      JSON.stringify({
        EdgeStartTimestamp: 1765274400000000000,
        ClientIP: "1.2.3.4",
        ClientRequestMethod: "GET",
        ClientRequestPath: "/docs",
        EdgeResponseStatus: 404,
        ClientRequestReferer: "https://chatgpt.com/",
        ClientRequestUserAgent: HUMAN,
      }),
      "not json",
      JSON.stringify({
        EdgeStartTimestamp: "2025-12-09T10:00:00Z",
        ClientIP: "5.6.7.8",
        ClientRequestURI: "/blog?x=1",
        EdgeResponseStatus: 200,
        ClientRequestUserAgent: HUMAN,
      }),
    ].join("\n");
    const generic = JSON.stringify({
      time: "2025-12-09T10:00:00Z",
      ip: "9.9.9.9",
      method: "get",
      path: "/",
      status: 301,
      userAgent: "ClaudeBot/1.0",
    });

    const v = parseDrainBody(vercel);
    expect(v.entries[0]).toMatchObject({ path: "/pricing", status: 200, ip: "20.15.240.1" });
    expect(v.entries[0]!.time.toISOString()).toBe("2025-12-09T10:00:00.000Z");
    const c = parseDrainBody(cloudflare);
    expect(c.records).toBe(2);
    expect(c.entries.map((e) => [e.path, e.time.toISOString()])).toEqual([
      ["/docs", "2025-12-09T10:00:00.000Z"],
      ["/blog", "2025-12-09T10:00:00.000Z"],
    ]);
    expect(parseDrainBody(generic).entries[0]).toMatchObject({ method: "GET", status: 301 });
  });

  it("keeps AI crawlers and AI referrals only", () => {
    const at = new Date();
    const e = (userAgent: string, referrer: string | null) => ({
      ip: "1.1.1.1",
      time: at,
      method: "GET",
      path: "/",
      status: 200,
      referrer,
      userAgent,
    });
    expect(isAiRelevant(e(GPTBOT, null))).toBe(true);
    expect(isAiRelevant(e(HUMAN, "https://chatgpt.com/"))).toBe(true);
    expect(isAiRelevant(e(HUMAN, "https://www.google.com/"))).toBe(false);
  });

  it("writes combined log lines the import pipeline reads back unchanged", () => {
    const entry = {
      ip: "20.15.240.1",
      time: new Date("2025-12-09T10:00:05Z"),
      method: "GET",
      path: "/a b",
      status: 200,
      referrer: 'https://chatgpt.com/"x',
      userAgent: GPTBOT,
    };
    const back = parseLogLine(toCombinedLine(entry));
    expect(back).toMatchObject({
      ip: "20.15.240.1",
      method: "GET",
      status: 200,
      referrer: "https://chatgpt.com/'x",
      userAgent: GPTBOT,
    });
    expect(back!.time.toISOString()).toBe("2025-12-09T10:00:05.000Z");
    expect(back!.path).toBe("/a%20b");
  });
});
