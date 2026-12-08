import { createLogger } from "@acknowleg/core";
import { withScheduler } from "@acknowleg/db";
import { getOwnerDb, resetDatabase, seedMembership, seedUser } from "@acknowleg/db/testing";
import { createBrand } from "@acknowleg/domain/brands";
import {
  addWatchedPage,
  createCompetitor,
  dispatchDuePageChecks,
  getCompetitorChange,
  listCompetitorChanges,
  listWatchedPages,
  removeWatchedPage,
  requestPageCheck,
  setWatchedPageActive,
} from "@acknowleg/domain/competitors";
import { JOB_REGISTRATIONS } from "@acknowleg/domain/jobs";
import { setWebsiteFetcherOverride } from "@acknowleg/domain/website";
import { executeDelivery, type JobEnvelope } from "@acknowleg/jobs";
import { resolveTenantById } from "@acknowleg/tenancy";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createTenant, type TenantFixture } from "../setup/fixtures";
import { recordingQueue } from "../setup/recording-queue";

const encode = (text: string) => new TextEncoder().encode(text);
const registration = JOB_REGISTRATIONS.find((r) => r.definition.name === "competitors.check-page")!;
const pricing = (price: string) =>
  `<html><head><title>Rival pricing</title></head><body><nav>Home</nav><main><h1>Pricing</h1><h2>Pro</h2><p>${price}/month</p><li>Unlimited events</li></main></body></html>`;

let org: TenantFixture;
let brandId: string;
let rivalId: string;
let html: string;
let robots: { status: number; body: string };

async function run(envelopes: JobEnvelope[]) {
  for (const envelope of envelopes) await executeDelivery(registration, envelope, { retryCount: 0, retryLimit: 2 });
}

let minutes = 0;

/** "Check now", a minute after the previous request (past the 60-second dedupe), then run it. */
async function check(pageId: string) {
  minutes += 1;
  vi.spyOn(Date, "now").mockReturnValue(Date.now() + minutes * 61_000);
  const queue = recordingQueue();
  await requestPageCheck(org.ctx, queue, brandId, pageId);
  vi.restoreAllMocks();
  await run(queue.sent);
}

async function watch(url: string) {
  const queue = recordingQueue();
  const page = await addWatchedPage(org.ctx, queue, brandId, { competitorId: rivalId, url, kind: "pricing" });
  return { page, queue };
}

beforeEach(async () => {
  await resetDatabase();
  html = pricing("$49");
  robots = { status: 200, body: "User-agent: AcknowlegBot\nDisallow: /private\n" };
  setWebsiteFetcherOverride(async (url) => {
    if (url === "https://rival.io/robots.txt")
      return { status: robots.status, finalUrl: url, body: encode(robots.body) };
    if (url === "https://rival.io/pricing") return { status: 200, finalUrl: url, body: encode(html) };
    return { status: 404, finalUrl: url, body: encode("") };
  });
  org = await createTenant("Watch Org");
  brandId = (await createBrand(org.ctx, { name: "Acme", domain: "acme.com" })).id;
  rivalId = (await createCompetitor(org.ctx, brandId, { name: "Rival", domain: "rival.io" })).id;
});

afterEach(() => setWebsiteFetcherOverride(undefined));

describe("competitor page monitoring", () => {
  it("records a first snapshot, ignores unchanged text and records a price change with an alert", async () => {
    const { page, queue } = await watch("https://rival.io/pricing#plans");
    expect(page.url).toBe("https://rival.io/pricing");
    await run(queue.sent);
    expect((await listWatchedPages(org.ctx, brandId))[0]).toMatchObject({ lastStatus: "First snapshot saved" });

    await check(page.id);
    expect((await listWatchedPages(org.ctx, brandId))[0]).toMatchObject({ lastStatus: "Unchanged" });

    html = pricing("$59");
    await check(page.id);
    const [summary] = await listCompetitorChanges(org.ctx, brandId);
    expect(summary).toMatchObject({ addedCount: 1, removedCount: 1, page: { competitor: { name: "Rival" } } });
    const change = await getCompetitorChange(org.ctx, brandId, summary!.id);
    expect(change).toMatchObject({ addedLines: ["$59/month"], removedLines: ["$49/month"] });
    expect(change.before.title).toBe("Rival pricing");

    const notification = await getOwnerDb().notification.findFirstOrThrow();
    expect(notification).toMatchObject({ kind: "competitor.page_changed", title: "Rival changed its pricing page" });
    expect(await getOwnerDb().competitorPageSnapshot.count()).toBe(2);
  });

  it("never fetches pages robots.txt disallows, or when robots.txt is unreachable", async () => {
    const { queue } = await watch("https://rival.io/private/plans");
    await run(queue.sent);
    expect((await listWatchedPages(org.ctx, brandId))[0]?.lastStatus).toBe(
      "Blocked by robots.txt (Disallow: /private)",
    );

    robots = { status: 503, body: "" };
    const second = await watch("https://rival.io/pricing");
    await run(second.queue.sent);
    const pages = await listWatchedPages(org.ctx, brandId);
    expect(pages.find((p) => p.id === second.page.id)?.lastStatus).toBe("robots.txt returned HTTP 503; not checked");
    expect(await getOwnerDb().competitorPageSnapshot.count()).toBe(0);
  });

  it("dispatches due pages once per day across organizations", async () => {
    const { page } = await watch("https://rival.io/pricing");
    await getOwnerDb().competitorPage.update({
      where: { id: page.id },
      data: { nextCheckAt: new Date(Date.now() - 1000) },
    });
    const queue = recordingQueue();
    const log = createLogger("test");
    expect(await dispatchDuePageChecks(queue, log)).toEqual({ dispatched: 1 });
    expect(await dispatchDuePageChecks(queue, log)).toEqual({ dispatched: 0 });
    expect(queue.sent).toHaveLength(1);

    const visible = await withScheduler(async (tx) => ({
      pages: await tx.competitorPage.count(),
      updated: (await tx.competitorPage.updateMany({ data: { isActive: false } })).count,
      snapshots: await tx.competitorPageSnapshot.count(),
    }));
    expect(visible).toEqual({ pages: 1, updated: 0, snapshots: 0 });
  });

  it("validates pages and protects recorded evidence", async () => {
    const add = (url: string, competitorId = rivalId) =>
      addWatchedPage(org.ctx, recordingQueue(), brandId, { competitorId, url, kind: "pricing" });
    await expect(add("https://evil.example/pricing")).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
    await expect(add("ftp://rival.io/pricing")).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
    const noDomain = (await createCompetitor(org.ctx, brandId, { name: "Nameless" })).id;
    await expect(add("https://rival.io/a", noDomain)).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
    await add("https://docs.rival.io/changelog");
    await expect(add("https://docs.rival.io/changelog")).rejects.toMatchObject({ code: "CONFLICT" });

    const { page, queue } = await watch("https://rival.io/pricing");
    await run(queue.sent);
    html = pricing("$59");
    await check(page.id);
    await expect(removeWatchedPage(org.ctx, brandId, page.id)).rejects.toMatchObject({ code: "CONFLICT" });
    await setWatchedPageActive(org.ctx, brandId, page.id, false);
    await expect(check(page.id)).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
    vi.restoreAllMocks();
    expect(await getOwnerDb().competitorPageSnapshot.count()).toBe(2);
  });

  it("enforces permissions and tenancy", async () => {
    const { page } = await watch("https://rival.io/pricing");
    const viewerUser = await seedUser("Viewer");
    await seedMembership(org.organizationId, viewerUser.id, "viewer");
    const viewer = await resolveTenantById(viewerUser.id, org.organizationId);
    expect(await listWatchedPages(viewer, brandId)).toHaveLength(1);
    await expect(
      addWatchedPage(viewer, recordingQueue(), brandId, {
        competitorId: rivalId,
        url: "https://rival.io/x",
        kind: "other",
      }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });

    const other = await createTenant("Other Org");
    await expect(listWatchedPages(other.ctx, brandId)).rejects.toMatchObject({ code: "NOT_FOUND" });
    const otherBrand = (await createBrand(other.ctx, { name: "Other", domain: "other.com" })).id;
    await expect(removeWatchedPage(other.ctx, otherBrand, page.id)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});
