import { getOwnerDb, resetDatabase } from "@statwide/db/testing";
import { createBrand } from "@statwide/domain/brands";
import {
  createLogDrain,
  deleteLogDrain,
  drainVerification,
  flushDrainHours,
  getCrawlerAnalytics,
  listLogDrains,
  receiveDrainPush,
} from "@statwide/domain/crawler-analytics";
import { clearRangeCache, JOB_REGISTRATIONS } from "@statwide/domain/jobs";
import { setWebsiteFetcherOverride } from "@statwide/domain/website";
import { executeDelivery } from "@statwide/jobs";
import { getStorage } from "@statwide/storage";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createTenant, type TenantFixture } from "../setup/fixtures";
import { recordingQueue } from "../setup/recording-queue";

const encode = (text: string) => new TextEncoder().encode(text);
const registration = JOB_REGISTRATIONS.find((r) => r.definition.name === "website.process-log")!;
const HOUR = 3_600_000;
const GPTBOT = "Mozilla/5.0 (compatible; GPTBot/1.2; +https://openai.com/gptbot)";
const HUMAN = "Mozilla/5.0 (Windows NT 10.0) Chrome/130.0";

let org: TenantFixture;
let brandId: string;

const vercel = (at: number, ip: string, path: string, userAgent: string, referer = "") => ({
  timestamp: at,
  proxy: { timestamp: at, method: "GET", path, statusCode: 200, userAgent: [userAgent], referer, clientIp: ip },
});

beforeEach(async () => {
  await resetDatabase();
  clearRangeCache();
  setWebsiteFetcherOverride(async (url) =>
    url === "https://openai.com/gptbot.json"
      ? { status: 200, finalUrl: url, body: encode(JSON.stringify({ prefixes: [{ ipv4Prefix: "132.196.86.0/24" }] })) }
      : { status: 404, finalUrl: url, body: encode("") },
  );
  org = await createTenant("Drain Org");
  brandId = (await createBrand(org.ctx, { name: "Acme", domain: "acme.com" })).id;
});
afterEach(() => setWebsiteFetcherOverride(undefined));

describe("log drains (A8)", () => {
  it("keeps only AI requests, then turns each finished hour into crawler activity", async () => {
    const drain = await createLogDrain(org.ctx, brandId, { name: "Vercel production", verifyCode: "abc123" });
    expect(await drainVerification(drain.token)).toEqual({ status: "verify", verifyCode: "abc123" });

    const pushedAt = new Date(Date.now() - 2 * HOUR);
    const t = pushedAt.getTime();
    const body = JSON.stringify([
      vercel(t, "132.196.86.10", "/pricing?ref=x", GPTBOT),
      vercel(t, "203.0.113.66", "/pricing", GPTBOT),
      vercel(t, "192.0.2.44", "/", HUMAN, "https://chatgpt.com/"),
      vercel(t, "198.51.100.200", "/account", HUMAN, "https://www.google.com/"),
    ]);
    expect(await receiveDrainPush(drain.token, body, pushedAt)).toEqual({
      status: "accepted",
      received: 4,
      kept: 3,
      dropped: false,
    });
    // The human visitor from Google was discarded on arrival: their IP was never stored.
    const [batch] = await getOwnerDb().logDrainBatch.findMany();
    const stored = new TextDecoder().decode(await getStorage().get(batch!.storageKey));
    expect(stored).not.toContain("198.51.100.200");
    expect(stored.split("\n").filter(Boolean)).toHaveLength(3);

    const queue = recordingQueue();
    const flushed = await flushDrainHours(queue);
    expect(flushed).toMatchObject({ hours: 1, imports: 1 });
    expect(await getOwnerDb().logDrainBatch.count()).toBe(0);
    expect(await getStorage().get(batch!.storageKey)).toBeNull();
    for (const envelope of queue.sent) await executeDelivery(registration, envelope, { retryCount: 0, retryLimit: 1 });

    const analytics = await getCrawlerAnalytics(org.ctx, brandId);
    // Drain hours feed the totals but are not listed as uploads.
    expect(analytics.imports).toHaveLength(0);
    const gpt = analytics.crawlers.find((c) => c.crawler === "GPTBot")!;
    expect(gpt.hits).toBe(2);
    expect(analytics.referralSources).toEqual([{ source: "ChatGPT", visits: 1 }]);
    expect((await listLogDrains(org.ctx, brandId))[0]).toMatchObject({ receivedTotal: 4, keptTotal: 3 });

    // The current hour is not flushed yet.
    await receiveDrainPush(drain.token, body);
    expect(await flushDrainHours(recordingQueue())).toMatchObject({ hours: 0 });

    await deleteLogDrain(org.ctx, brandId, drain.id);
    expect(await getOwnerDb().logImport.count()).toBe(0);
    expect(await getOwnerDb().logDrainBatch.count()).toBe(0);
  });

  it("refuses unknown tokens, non-admins, and other organizations", async () => {
    expect(await receiveDrainPush("swd_" + "x".repeat(43), "[]")).toEqual({ status: "unknown" });
    expect(await drainVerification("nope")).toEqual({ status: "unknown" });
    await expect(createLogDrain({ ...org.ctx, role: "member" }, brandId, { name: "x1" })).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    const other = await createTenant("Other Org");
    await expect(createLogDrain(other.ctx, brandId, { name: "steal" })).rejects.toMatchObject({ code: "NOT_FOUND" });
    const drain = await createLogDrain(org.ctx, brandId, { name: "Generic" });
    await expect(deleteLogDrain(other.ctx, brandId, drain.id)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});
