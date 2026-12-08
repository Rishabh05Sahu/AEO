import { FixtureAdCreativeWriter, setAdCreativeWriterOverride } from "@acknowleg/answer-engines";
import { createLogger } from "@acknowleg/core";
import { withScheduler } from "@acknowleg/db";
import { getOwnerDb, resetDatabase, seedMembership, seedUser } from "@acknowleg/db/testing";
import {
  AdLibraryError,
  decideVariant,
  deleteManualAd,
  dispatchDueAdSyncs,
  exportApprovedCreatives,
  FixtureAdLibrary,
  getCompetitorAds,
  getCompetitorAdScreenshot,
  getCreativeSet,
  requestCreatives,
  saveAdSource,
  saveManualAd,
  setAdLibraryOverride,
  type LibraryAd,
} from "@acknowleg/domain/ads";
import { createBrand } from "@acknowleg/domain/brands";
import { createCompetitor } from "@acknowleg/domain/competitors";
import { createClaim } from "@acknowleg/domain/factcheck";
import { JOB_REGISTRATIONS } from "@acknowleg/domain/jobs";
import { setWebsiteFetcherOverride } from "@acknowleg/domain/website";
import { executeDelivery } from "@acknowleg/jobs";
import { resolveTenantById, type TenantContext } from "@acknowleg/tenancy";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createTenant, type TenantFixture } from "../setup/fixtures";
import { recordingQueue, type RecordingQueue } from "../setup/recording-queue";

const registrationFor = (name: string) => JOB_REGISTRATIONS.find((r) => r.definition.name === name)!;
const encode = (text: string) => new TextEncoder().encode(text);
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);

let org: TenantFixture;
let member: TenantContext;
let viewer: TenantContext;
let brandId: string;
let rivalId: string;
let libraryAds: LibraryAd[];

const libraryAd = (id: string, over: Partial<LibraryAd> = {}): LibraryAd => ({
  externalId: id,
  pageId: "123456",
  pageName: "Rival",
  bodies: [`Rival ad ${id}: analytics for growing teams.`],
  titles: ["Try Rival"],
  descriptions: [],
  captions: ["rival.io"],
  snapshotUrl: `https://www.facebook.com/ads/library/?id=${id}`,
  publisherPlatforms: ["facebook"],
  languages: ["en"],
  deliveryStart: new Date("2026-10-01"),
  deliveryStop: null,
  ...over,
});

async function run(job: string, queue: RecordingQueue, retryCount = 0, retryLimit = 0) {
  const sent = [...queue.sent];
  queue.sent.length = 0;
  for (const envelope of sent) await executeDelivery(registrationFor(job), envelope, { retryCount, retryLimit });
}

beforeEach(async () => {
  await resetDatabase();
  libraryAds = [libraryAd("1"), libraryAd("2")];
  setAdLibraryOverride(new FixtureAdLibrary(() => libraryAds));
  setAdCreativeWriterOverride(new FixtureAdCreativeWriter());
  setWebsiteFetcherOverride(async (url) =>
    url.endsWith("/robots.txt")
      ? { status: 404, finalUrl: url, body: encode("") }
      : { status: 200, finalUrl: url, body: encode("<main><h1>Acme demo</h1><p>Book a 20-minute demo.</p></main>") },
  );
  org = await createTenant("Ad Research Org");
  const m = await seedUser("Marketer");
  await seedMembership(org.organizationId, m.id, "member");
  member = await resolveTenantById(m.id, org.organizationId);
  const v = await seedUser("Viewer");
  await seedMembership(org.organizationId, v.id, "viewer");
  viewer = await resolveTenantById(v.id, org.organizationId);
  brandId = (
    await createBrand(org.ctx, { name: "Acme", domain: "acme.com", description: "Acme is product analytics." })
  ).id;
  rivalId = (await createCompetitor(org.ctx, brandId, { name: "Rival", domain: "rival.io" })).id;
});

afterEach(() => {
  setAdLibraryOverride(undefined);
  setAdCreativeWriterOverride(undefined);
  setWebsiteFetcherOverride(undefined);
});

describe("competitor ad research (ADV-08)", () => {
  it("syncs library ads, upserts without duplicates, and alerts only on later new ads", async () => {
    const queue = recordingQueue();
    await saveAdSource(member, queue, brandId, rivalId, {
      pageIds: "https://www.facebook.com/ads/library/?view_all_page_id=123456",
      countries: ["GB", "DE"],
    });
    await run("ads.sync-competitor-ads", queue);
    let data = await getCompetitorAds(member, brandId, rivalId, {});
    expect(data.ads.map((a) => a.externalId).sort()).toEqual(["1", "2"]);
    expect(data.ads[0]).toMatchObject({ source: "fixture", countries: ["GB", "DE"] });
    expect(data.source).toMatchObject({ pageIds: ["123456"], lastStatus: "2 ads, 2 new" });
    expect(await getOwnerDb().notification.count({ where: { kind: "competitor.ads_new" } })).toBe(0);
    expect(await getOwnerDb().usageEvent.count({ where: { meter: "ad_library.call" } })).toBe(1);

    libraryAds = [libraryAd("1", { bodies: ["Edited text"] }), libraryAd("2"), libraryAd("3")];
    const again = recordingQueue();
    await getOwnerDb().competitorAdSource.updateMany({ data: { nextSyncAt: new Date(Date.now() - 1000) } });
    expect(await dispatchDueAdSyncs(again, createLogger("test"))).toEqual({ dispatched: 1 });
    expect(await dispatchDueAdSyncs(again, createLogger("test"))).toEqual({ dispatched: 0 });
    await run("ads.sync-competitor-ads", again);
    data = await getCompetitorAds(member, brandId, rivalId, {});
    expect(data.ads).toHaveLength(3);
    expect(data.ads.find((a) => a.externalId === "1")?.bodies).toEqual(["Edited text"]);
    const alerts = await getOwnerDb().notification.findMany({ where: { kind: "competitor.ads_new" } });
    expect(alerts.length).toBeGreaterThan(0);
    expect(alerts[0]!.title).toBe("Rival started 1 new ad");

    const visible = await withScheduler((tx) => tx.competitorAd.count());
    expect(visible).toBe(0);
  });

  it("does not retry an expired token and records why", async () => {
    setAdLibraryOverride(
      new FixtureAdLibrary(() => {
        throw new AdLibraryError("auth", "Meta Ad Library: the access token has expired");
      }),
    );
    const queue = recordingQueue();
    await saveAdSource(member, queue, brandId, rivalId, { pageIds: "123456", countries: ["GB"] });
    await run("ads.sync-competitor-ads", queue, 0, 3);
    const run1 = await getOwnerDb().jobRun.findFirstOrThrow({ where: { jobName: "ads.sync-competitor-ads" } });
    expect(run1.status).toBe("failed");
    const data = await getCompetitorAds(member, brandId, rivalId, {});
    expect(data.source?.lastStatus).toContain("expired");
  });

  it("saves manual ads with a checked screenshot, and enforces permissions and tenancy", async () => {
    const ad = await saveManualAd(
      member,
      brandId,
      rivalId,
      {
        platform: "linkedin",
        country: "in",
        headline: "Rival for India",
        body: "Analytics in INR.",
        linkUrl: "https://rival.io/in",
      },
      PNG,
    );
    const shot = await getCompetitorAdScreenshot(viewer, brandId, ad.id);
    expect(shot.contentType).toBe("image/png");
    await expect(
      saveManualAd(member, brandId, rivalId, { platform: "meta", headline: "x", body: "y" }, encode("<svg></svg>")),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
    await expect(
      saveManualAd(viewer, brandId, rivalId, { platform: "meta", headline: "x", body: "y" }, null),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });

    const data = await getCompetitorAds(viewer, brandId, rivalId, { source: "manual" });
    expect(data.ads).toHaveLength(1);
    expect(data.ads[0]).toMatchObject({
      source: "manual",
      platform: "linkedin",
      countries: ["IN"],
      capturedBy: "Marketer",
    });

    const other = await createTenant("Other Org");
    const otherBrand = (await createBrand(other.ctx, { name: "Other", domain: "other.com" })).id;
    await expect(getCompetitorAds(other.ctx, brandId, rivalId, {})).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(getCompetitorAdScreenshot(other.ctx, otherBrand, ad.id)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(deleteManualAd(other.ctx, otherBrand, ad.id)).rejects.toMatchObject({ code: "NOT_FOUND" });

    await deleteManualAd(member, brandId, ad.id);
    expect((await getCompetitorAds(member, brandId, rivalId, {})).ads).toHaveLength(0);
  });
});

describe("AI ad copy (ADV-07)", () => {
  async function addClaims() {
    await createClaim(org.ctx, brandId, { type: "pricing", text: "Plans start at $49 per month" });
    await createClaim(org.ctx, brandId, { type: "company", text: "Used by 1,200 teams" });
  }

  it("writes verified drafts from evidence; approval and export need ads:approve", async () => {
    await addClaims();
    const queue = recordingQueue();
    const set = await requestCreatives(member, queue, brandId, {
      platform: "google_rsa",
      objective: "Book demos",
      audience: "Marketing leads",
      landingUrl: "https://acme.com/demo",
    });
    await run("ads.generate-creatives", queue);
    const ready = await getCreativeSet(member, brandId, set.id);
    expect(ready.status).toBe("ready");
    expect(ready.evidence.map((e) => e.id)).toEqual(expect.arrayContaining(["C1", "C2", "B1", "L1"]));
    expect(ready.variants.length).toBeGreaterThan(0);
    expect(ready.variants.every((v) => v.status === "draft")).toBe(true);
    const run1 = await getOwnerDb().jobRun.findFirstOrThrow({ where: { jobName: "ads.generate-creatives" } });
    expect(await getOwnerDb().usageEvent.count({ where: { meter: "answer_engine.call", jobRunId: run1.id } })).toBe(1);

    const variant = ready.variants[0]!;
    await expect(decideVariant(member, brandId, variant.id, { decision: "approved" })).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    await expect(exportApprovedCreatives(member, brandId, set.id)).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
    await decideVariant(org.ctx, brandId, variant.id, { decision: "approved" });
    const { filename, csv } = await exportApprovedCreatives(member, brandId, set.id);
    expect(filename).toMatch(/\.csv$/);
    expect(csv.split("\n")[0]).toContain("Headline 1");
    expect(csv).toContain("https://acme.com/demo");
  });

  it("drops over-limit variants and refuses landing pages off the brand's domain", async () => {
    await addClaims();
    setAdCreativeWriterOverride(
      new FixtureAdCreativeWriter(() => [
        {
          angle: "Good",
          primaryText: "Plans from $49 a month.",
          headlines: ["Acme analytics"],
          descriptions: [],
          cta: "LEARN_MORE",
          cites: ["C1"],
        },
        {
          angle: "Too long",
          primaryText: "x",
          headlines: ["h".repeat(41)],
          descriptions: [],
          cta: "LEARN_MORE",
          cites: [],
        },
      ]),
    );
    const queue = recordingQueue();
    await expect(
      requestCreatives(member, queue, brandId, {
        platform: "meta",
        objective: "Book demos",
        audience: "Leads",
        landingUrl: "https://evil.example/landing",
      }),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
    const set = await requestCreatives(member, queue, brandId, {
      platform: "meta",
      objective: "Book demos",
      audience: "Leads",
    });
    await run("ads.generate-creatives", queue);
    const ready = await getCreativeSet(member, brandId, set.id);
    expect(ready.variants.map((v) => v.angle)).toEqual(["Good"]);
    expect(ready.dropped).toMatchObject({ over_limit: 1 });
  });

  it("makes no model call without enough evidence or budget", async () => {
    const queue = recordingQueue();
    await getOwnerDb().brand.update({ where: { id: brandId }, data: { description: null } });
    const thin = await requestCreatives(member, queue, brandId, {
      platform: "linkedin",
      objective: "Hire",
      audience: "Engineers",
    });
    await run("ads.generate-creatives", queue);
    expect((await getCreativeSet(member, brandId, thin.id)).status).toBe("insufficient_evidence");

    await addClaims();
    await getOwnerDb().brand.update({ where: { id: brandId }, data: { description: "Acme is product analytics." } });
    await getOwnerDb().entitlement.create({
      data: { organizationId: org.organizationId, key: "answer_engine.calls.monthly", limitValue: 0 },
    });
    const broke = await requestCreatives(member, queue, brandId, {
      platform: "meta",
      objective: "Demos",
      audience: "Leads",
    });
    await run("ads.generate-creatives", queue);
    expect((await getCreativeSet(member, brandId, broke.id)).status).toBe("failed");
    expect(await getOwnerDb().usageEvent.count({ where: { meter: "answer_engine.call" } })).toBe(0);
  });
});
