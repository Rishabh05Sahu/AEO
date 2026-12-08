import { gzipSync } from "node:zlib";
import { getOwnerDb, resetDatabase, seedMembership, seedUser } from "@acknowleg/db/testing";
import { createBrand } from "@acknowleg/domain/brands";
import { createLogImport, deleteLogImport, getCrawlerAnalytics } from "@acknowleg/domain/crawler-analytics";
import { clearRangeCache, JOB_REGISTRATIONS } from "@acknowleg/domain/jobs";
import { setWebsiteFetcherOverride } from "@acknowleg/domain/website";
import { executeDelivery } from "@acknowleg/jobs";
import { getStorage } from "@acknowleg/storage";
import { resolveTenantById } from "@acknowleg/tenancy";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createTenant, type TenantFixture } from "../setup/fixtures";
import { recordingQueue } from "../setup/recording-queue";

const encode = (text: string) => new TextEncoder().encode(text);
const registration = JOB_REGISTRATIONS.find((r) => r.definition.name === "website.process-log")!;
const line = (ip: string, time: string, path: string, status: number, referrer: string, ua: string) =>
  `${ip} - - [${time} +0000] "GET ${path} HTTP/1.1" ${status} 512 "${referrer}" "${ua}"`;
const LOG = [
  line("132.196.86.10", "01/Dec/2026:01:00:00", "/pricing", 200, "-", "Mozilla/5.0 (compatible; GPTBot/1.2)"),
  line(
    "132.196.86.11",
    "01/Dec/2026:02:00:00",
    "/docs/setup?token=secret",
    404,
    "-",
    "Mozilla/5.0 (compatible; GPTBot/1.2)",
  ),
  line("203.0.113.66", "01/Dec/2026:03:00:00", "/pricing", 200, "-", "Mozilla/5.0 (compatible; GPTBot/1.2)"),
  line("198.51.100.7", "02/Dec/2026:04:00:00", "/blog/post", 200, "-", "ClaudeBot/1.0"),
  line("192.0.2.44", "02/Dec/2026:05:00:00", "/pricing", 200, "https://chatgpt.com/", "Mozilla/5.0 Chrome/130"),
  line("192.0.2.45", "02/Dec/2026:05:10:00", "/", 200, "https://www.google.com/", "Mozilla/5.0 Chrome/130"),
  "this line is not a log line",
].join("\n");

let org: TenantFixture;
let brandId: string;

async function upload(bytes: Uint8Array, fileName = "access.log") {
  const queue = recordingQueue();
  const record = await createLogImport(org.ctx, queue, brandId, { fileName, bytes });
  for (const envelope of queue.sent)
    await executeDelivery(registration, envelope, { retryCount: 0, retryLimit: 1 }).catch(() => undefined);
  return record;
}

beforeEach(async () => {
  await resetDatabase();
  clearRangeCache();
  setWebsiteFetcherOverride(async (url) =>
    url === "https://openai.com/gptbot.json"
      ? { status: 200, finalUrl: url, body: encode(JSON.stringify({ prefixes: [{ ipv4Prefix: "132.196.86.0/24" }] })) }
      : { status: 404, finalUrl: url, body: encode("") },
  );
  org = await createTenant("Logs Org");
  brandId = (await createBrand(org.ctx, { name: "Acme", domain: "acme.com" })).id;
});

afterEach(() => setWebsiteFetcherOverride(undefined));

describe("access log analytics", () => {
  it("reports verified and spoofed crawler hits, paths and AI referrals, then deletes the file", async () => {
    const record = await upload(gzipSync(encode(LOG)), "access.log.gz");
    const analytics = await getCrawlerAnalytics(org.ctx, brandId);
    expect(analytics.imports[0]).toMatchObject({
      status: "processed",
      lines: 7,
      parsed: 6,
      crawlerHits: 4,
      referralVisits: 1,
      storageKey: null,
    });
    expect(
      analytics.crawlers.map((c) => [c.crawler, c.hits, c.verified, c.notInRanges, c.verifiable, c.errors]),
    ).toEqual([
      ["GPTBot", 3, 2, 1, true, 1],
      ["ClaudeBot", 1, 0, 0, false, 0],
    ]);
    expect(analytics.crawlers[0]?.topPaths).toEqual([
      { path: "/pricing", hits: 2, lastStatus: 200 },
      { path: "/docs/setup", hits: 1, lastStatus: 404 },
    ]);
    expect(analytics.referralSources).toEqual([{ source: "ChatGPT", visits: 1 }]);
    expect(analytics.landingPages).toEqual([{ source: "ChatGPT", path: "/pricing", visits: 1 }]);
    expect(await getStorage().get(`orgs/${org.organizationId}/logs/${record.id}`)).toBeNull();

    const stored = JSON.stringify([
      await getOwnerDb().crawlerDay.findMany(),
      await getOwnerDb().crawlerPath.findMany(),
      await getOwnerDb().aiReferral.findMany(),
    ]);
    expect(stored).not.toMatch(/\d+\.\d+\.\d+\.\d+|secret/);
  });

  it("marks unreadable files failed, deletes them, and reports overlapping uploads", async () => {
    const bad = await upload(encode("not a log\nstill not"));
    expect(await getOwnerDb().logImport.findUniqueOrThrow({ where: { id: bad.id } })).toMatchObject({
      status: "failed",
      storageKey: null,
    });
    await upload(encode(LOG));
    await upload(encode(LOG), "again.log");
    expect((await getCrawlerAnalytics(org.ctx, brandId)).overlapping).toBe(true);
  });

  it("deletes an upload with its aggregates", async () => {
    const record = await upload(encode(LOG));
    await deleteLogImport(org.ctx, brandId, record.id);
    expect(await getOwnerDb().crawlerDay.count()).toBe(0);
    expect((await getCrawlerAnalytics(org.ctx, brandId)).crawlers).toEqual([]);
  });

  it("enforces limits, permissions and tenancy", async () => {
    await expect(upload(new Uint8Array(0))).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
    await upload(encode(LOG));
    const viewerUser = await seedUser("Viewer");
    await seedMembership(org.organizationId, viewerUser.id, "viewer");
    const viewer = await resolveTenantById(viewerUser.id, org.organizationId);
    expect((await getCrawlerAnalytics(viewer, brandId)).crawlers).toHaveLength(2);
    await expect(
      createLogImport(viewer, recordingQueue(), brandId, { fileName: "a.log", bytes: encode(LOG) }),
    ).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    const other = await createTenant("Other Org");
    await expect(getCrawlerAnalytics(other.ctx, brandId)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});
