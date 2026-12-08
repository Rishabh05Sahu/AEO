import { describe, expect, it } from "vitest";
import { aggregateLog } from "./aggregate";
import { parseLogLine } from "./log-line";

const line = (ip: string, time: string, path: string, status: number, referrer: string, ua: string) =>
  parseLogLine(`${ip} - - [${time} +0000] "GET ${path} HTTP/1.1" ${status} 10 "${referrer}" "${ua}"`)!;

describe("aggregateLog", () => {
  const entries = [
    line("132.196.86.1", "01/Dec/2026:01:00:00", "/pricing", 200, "-", "GPTBot/1.2"),
    line("132.196.86.2", "01/Dec/2026:02:00:00", "/pricing", 404, "-", "GPTBot/1.2"),
    line("9.9.9.9", "01/Dec/2026:03:00:00", "/docs", 200, "-", "GPTBot/1.2"),
    line("1.1.1.1", "02/Dec/2026:04:00:00", "/blog", 503, "-", "ClaudeBot/1.0"),
    line("8.8.8.8", "02/Dec/2026:05:00:00", "/pricing", 200, "https://chatgpt.com/", "Mozilla/5.0 Chrome/130"),
    line("8.8.8.8", "02/Dec/2026:05:01:00", "/pricing", 200, "https://www.google.com/", "Mozilla/5.0 Chrome/130"),
    line("8.8.8.8", "02/Dec/2026:05:02:00", "/x", 404, "https://chatgpt.com/", "Mozilla/5.0 Chrome/130"),
  ];
  const verify = (crawler: string, ip: string) =>
    crawler === "GPTBot" ? (ip.startsWith("132.196.86.") ? "verified" : "not_in_ranges") : "no_published_ranges";

  it("counts crawler hits per day, verification and status class; paths per crawler; AI referrals", () => {
    const result = aggregateLog(entries, verify);
    expect(result.crawlerHits).toBe(4);
    expect(result.referralVisits).toBe(1);
    expect(
      result.crawlerDays.map((d) => [d.day, d.crawler, d.verification, d.hits, d.ok2xx, d.client4xx, d.server5xx]),
    ).toEqual([
      ["2026-12-01", "GPTBot", "verified", 2, 1, 1, 0],
      ["2026-12-01", "GPTBot", "not_in_ranges", 1, 1, 0, 0],
      ["2026-12-02", "ClaudeBot", "no_published_ranges", 1, 0, 0, 1],
    ]);
    expect(result.crawlerPaths.find((p) => p.crawler === "GPTBot" && p.path === "/pricing")).toMatchObject({
      hits: 2,
      lastStatus: 404,
    });
    expect(result.referrals).toEqual([{ day: "2026-12-02", source: "ChatGPT", path: "/pricing", visits: 1 }]);
  });

  it("never exposes IP addresses in the aggregates", () => {
    expect(JSON.stringify(aggregateLog(entries, verify))).not.toMatch(/\d+\.\d+\.\d+\.\d+/);
  });
});

describe("readLogEntries", () => {
  it("streams plain and gzip logs, counts lines and rejects corrupt gzip", async () => {
    const { gzipSync } = await import("node:zlib");
    const { readLogEntries } = await import("./read-log");
    const text = ['1.1.1.1 - - [01/Dec/2026:01:00:00 +0000] "GET / HTTP/1.1" 200 1 "-" "GPTBot/1.2"', "junk", ""].join(
      "\n",
    );
    for (const bytes of [new TextEncoder().encode(text), gzipSync(text)]) {
      const counts = { lines: 0 };
      const read = [];
      for await (const entry of readLogEntries(bytes, counts)) read.push(entry.path);
      expect([read, counts.lines]).toEqual([["/"], 2]);
    }
    const corrupt = Uint8Array.from([0x1f, 0x8b, 1, 2, 3, 4, 5]);
    await expect(async () => {
      for await (const entry of readLogEntries(corrupt, { lines: 0 })) void entry;
    }).rejects.toThrow();
  });

  it("stops at the decompressed size limit (gzip bomb protection)", async () => {
    const { gzipSync } = await import("node:zlib");
    const { LogTooLargeError, readLogEntries } = await import("./read-log");
    const bomb = gzipSync("x".repeat(1_000_000));
    expect(bomb.length).toBeLessThan(5_000);
    await expect(async () => {
      for await (const entry of readLogEntries(bomb, { lines: 0 }, 10_000)) void entry;
    }).rejects.toBeInstanceOf(LogTooLargeError);
  });
});
