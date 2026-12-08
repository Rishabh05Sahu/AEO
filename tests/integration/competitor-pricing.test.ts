import { FixturePricingExtractor, setPricingExtractorOverride } from "@acknowleg/answer-engines";
import { getOwnerDb, resetDatabase, seedMembership, seedUser } from "@acknowleg/db/testing";
import { createBrand } from "@acknowleg/domain/brands";
import {
  addWatchedPage,
  createCompetitor,
  getCompetitorPricing,
  requestPageCheck,
  requestPricingExtraction,
} from "@acknowleg/domain/competitors";
import { JOB_REGISTRATIONS } from "@acknowleg/domain/jobs";
import { setWebsiteFetcherOverride } from "@acknowleg/domain/website";
import { executeDelivery, type JobEnvelope } from "@acknowleg/jobs";
import { resolveTenantById } from "@acknowleg/tenancy";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createTenant, type TenantFixture } from "../setup/fixtures";
import { recordingQueue } from "../setup/recording-queue";

const encode = (text: string) => new TextEncoder().encode(text);
const registrationFor = (name: string) => JOB_REGISTRATIONS.find((r) => r.definition.name === name)!;
const page = (plans: string) => `<html><body><main><h1>Pricing</h1>${plans}</main></body></html>`;
const plan = (name: string, price: string) => `<h2>${name}</h2><p>${price}</p><li>Unlimited events</li>`;

let org: TenantFixture;
let brandId: string;
let rivalId: string;
let html: string;
let minutes = 0;

async function run(job: string, envelopes: JobEnvelope[]) {
  for (const envelope of envelopes)
    await executeDelivery(registrationFor(job), envelope, { retryCount: 0, retryLimit: 1 });
}

/** Requests run a minute apart so the 60-second request dedupe never merges them. */
async function later<T>(request: () => Promise<T>): Promise<T> {
  minutes += 1;
  vi.spyOn(Date, "now").mockReturnValue(Date.now() + minutes * 61_000);
  try {
    return await request();
  } finally {
    vi.restoreAllMocks();
  }
}

async function check(pageId: string) {
  const queue = recordingQueue();
  await later(() => requestPageCheck(org.ctx, queue, brandId, pageId));
  await run("competitors.check-page", queue.sent);
}

async function watch(url: string, kind: "pricing" | "features" = "pricing") {
  const queue = recordingQueue();
  const watched = await addWatchedPage(org.ctx, queue, brandId, { competitorId: rivalId, url, kind });
  await run("competitors.check-page", queue.sent);
  return watched;
}

beforeEach(async () => {
  await resetDatabase();
  html = page(plan("Free", "$0 forever") + plan("Pro", "$49/month"));
  setWebsiteFetcherOverride(async (url) =>
    url.endsWith("/robots.txt")
      ? { status: 404, finalUrl: url, body: encode("") }
      : { status: 200, finalUrl: url, body: encode(html) },
  );
  setPricingExtractorOverride(new FixturePricingExtractor());
  org = await createTenant("Pricing Org");
  brandId = (await createBrand(org.ctx, { name: "Acme", domain: "acme.com" })).id;
  rivalId = (await createCompetitor(org.ctx, brandId, { name: "Rival", domain: "rival.io" })).id;
});

afterEach(() => {
  setWebsiteFetcherOverride(undefined);
  setPricingExtractorOverride(undefined);
});

describe("competitor pricing", () => {
  it("reads plans from snapshots, records a price change and alerts members", async () => {
    const watched = await watch("https://rival.io/pricing");
    let pricing = await getCompetitorPricing(org.ctx, brandId);
    expect(
      pricing.pages[0]?.extraction?.plans.map((p) => [p.name, p.priceText, p.kind, p.amount?.toNumber(), p.period]),
    ).toEqual([
      ["Free", "$0 forever", "free", 0, null],
      ["Pro", "$49/month", "paid", 49, "month"],
    ]);
    expect(pricing.pages[0]?.extraction).toMatchObject({
      status: "extracted",
      engine: "fixture",
      extractorVersion: "pricing-v1",
    });

    html = page(plan("Free", "$0 forever") + plan("Pro", "$59/month") + plan("Team", "$99/month"));
    await check(watched.id);
    pricing = await getCompetitorPricing(org.ctx, brandId);
    expect(pricing.changes.map((c) => [c.kind, c.planName, c.beforeText, c.afterText]).sort()).toEqual([
      ["plan_added", "Team", null, "$99/month"],
      ["price_changed", "Pro", "$49/month", "$59/month"],
    ]);
    const alert = await getOwnerDb().notification.findFirstOrThrow({ where: { kind: "competitor.pricing_changed" } });
    expect(alert.title).toBe("Rival changed its pricing");
    expect(alert.body).toContain('"Pro" price changed from "$49/month" to "$59/month"');
    expect(await getOwnerDb().usageEvent.count({ where: { meter: "answer_engine.call" } })).toBe(2);
  });

  it("records a failed extraction without failing the check, and can retry it", async () => {
    setPricingExtractorOverride(
      new FixturePricingExtractor(() => {
        throw new Error("model unavailable");
      }),
    );
    const watched = await watch("https://rival.io/pricing");
    expect(await getOwnerDb().competitorPageSnapshot.count()).toBe(1);
    expect((await getCompetitorPricing(org.ctx, brandId)).pages[0]?.extraction).toMatchObject({
      status: "failed",
      errorMessage: "model unavailable",
    });

    setPricingExtractorOverride(new FixturePricingExtractor());
    const queue = recordingQueue();
    await later(() => requestPricingExtraction(org.ctx, queue, brandId, watched.id));
    await run("competitors.extract-pricing", queue.sent);
    expect((await getCompetitorPricing(org.ctx, brandId)).pages[0]?.extraction).toMatchObject({
      status: "extracted",
      plansFound: 2,
    });
  });

  it("only reads pricing pages, and never reports a page without plans as all plans removed", async () => {
    await watch("https://rival.io/features", "features");
    expect(await getOwnerDb().pricingExtraction.count()).toBe(0);

    const watched = await watch("https://rival.io/pricing");
    html = page("<p>Our pricing page is being redesigned.</p>");
    await check(watched.id);
    expect(await getOwnerDb().pricingChange.count()).toBe(0);
    const latest = await getOwnerDb().pricingExtraction.findFirstOrThrow({ orderBy: { createdAt: "desc" } });
    expect(latest.status).toBe("no_plans");
  });

  it("enforces permissions, configuration and tenancy", async () => {
    const watched = await watch("https://rival.io/pricing");
    const viewerUser = await seedUser("Viewer");
    await seedMembership(org.organizationId, viewerUser.id, "viewer");
    const viewer = await resolveTenantById(viewerUser.id, org.organizationId);
    expect((await getCompetitorPricing(viewer, brandId)).pages).toHaveLength(1);
    await expect(requestPricingExtraction(viewer, recordingQueue(), brandId, watched.id)).rejects.toMatchObject({
      code: "FORBIDDEN",
    });

    setPricingExtractorOverride(null);
    await expect(requestPricingExtraction(org.ctx, recordingQueue(), brandId, watched.id)).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });
    const other = await createTenant("Other Org");
    await expect(getCompetitorPricing(other.ctx, brandId)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});
