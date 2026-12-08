import { FixtureFactExtractor, setFactExtractorOverride } from "@acknowleg/answer-engines";
import { getOwnerDb, resetDatabase, seedMembership, seedUser } from "@acknowleg/db/testing";
import { createBrand } from "@acknowleg/domain/brands";
import {
  addWatchedPage,
  createCompetitor,
  getCompetitorFacts,
  requestFactExtraction,
  requestPageCheck,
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
const page = (items: string[]) =>
  `<html><body><main><h1>Features</h1>${items.map((i) => `<li>${i}</li>`).join("")}</main></body></html>`;

let org: TenantFixture;
let brandId: string;
let ids: Record<string, string>;
let html: Record<string, string>;
let minutes = 0;

async function run(job: string, envelopes: JobEnvelope[]) {
  for (const envelope of envelopes)
    await executeDelivery(registrationFor(job), envelope, { retryCount: 0, retryLimit: 1 });
}

async function later<T>(request: () => Promise<T>): Promise<T> {
  minutes += 1;
  vi.spyOn(Date, "now").mockReturnValue(Date.now() + minutes * 61_000);
  try {
    return await request();
  } finally {
    vi.restoreAllMocks();
  }
}

async function watch(competitor: string, url: string) {
  const queue = recordingQueue();
  const watched = await addWatchedPage(org.ctx, queue, brandId, {
    competitorId: ids[competitor],
    url,
    kind: "features",
  });
  await run("competitors.check-page", queue.sent);
  return watched;
}

beforeEach(async () => {
  await resetDatabase();
  html = {
    "rival.io": page([
      "Funnel analysis tools",
      "Session replay for apps",
      "Integrates with Salesforce",
      "Integrates with Slack",
    ]),
    "stellar.dev": page(["Cohort retention charts", "Integrates with Salesforce"]),
  };
  setWebsiteFetcherOverride(async (url) => {
    const host = new URL(url).hostname;
    return url.endsWith("/robots.txt")
      ? { status: 404, finalUrl: url, body: encode("") }
      : { status: 200, finalUrl: url, body: encode(html[host] ?? "") };
  });
  setFactExtractorOverride(new FixtureFactExtractor());
  org = await createTenant("Facts Org");
  brandId = (await createBrand(org.ctx, { name: "Acme", domain: "acme.com" })).id;
  ids = {
    rival: (await createCompetitor(org.ctx, brandId, { name: "Rival", domain: "rival.io" })).id,
    stellar: (await createCompetitor(org.ctx, brandId, { name: "Stellar", domain: "stellar.dev" })).id,
  };
});

afterEach(() => {
  setWebsiteFetcherOverride(undefined);
  setFactExtractorOverride(undefined);
});

describe("competitor features and integrations", () => {
  it("reads facts with evidence lines, builds the integration matrix and records changes with an alert", async () => {
    const rival = await watch("rival", "https://rival.io/features");
    await watch("stellar", "https://stellar.dev/features");
    let facts = await getCompetitorFacts(org.ctx, brandId);
    const rivalPage = facts.pages.find((p) => p.competitorName === "Rival")!;
    expect(rivalPage.extraction?.facts.map((f) => [f.kind, f.name, f.line])).toEqual([
      ["feature", "Funnel analysis tools", 2],
      ["feature", "Session replay for apps", 3],
      ["integration", "Salesforce", 4],
      ["integration", "Slack", 5],
    ]);
    expect(facts.integrationMatrix.rows.map((r) => [r.name, Object.keys(r.present).length])).toEqual([
      ["Salesforce", 2],
      ["Slack", 1],
    ]);

    html["rival.io"] = page([
      "Funnel analysis tools",
      "Session replay for apps",
      "Integrates with Salesforce",
      "Integrates with HubSpot",
    ]);
    const queue = recordingQueue();
    await later(() => requestPageCheck(org.ctx, queue, brandId, rival.id));
    await run("competitors.check-page", queue.sent);
    facts = await getCompetitorFacts(org.ctx, brandId);
    expect(facts.changes.map((c) => [c.change, c.kind, c.name]).sort()).toEqual([
      ["added", "integration", "HubSpot"],
      ["removed", "integration", "Slack"],
    ]);
    const alert = await getOwnerDb().notification.findFirstOrThrow({ where: { kind: "competitor.features_changed" } });
    expect(alert.title).toBe("Rival changed its features or integrations");
  });

  it("records a failed extraction without failing the check and retries it", async () => {
    setFactExtractorOverride(
      new FixtureFactExtractor(() => {
        throw new Error("model unavailable");
      }),
    );
    const rival = await watch("rival", "https://rival.io/features");
    expect((await getCompetitorFacts(org.ctx, brandId)).pages[0]?.extraction).toMatchObject({ status: "failed" });
    setFactExtractorOverride(new FixtureFactExtractor());
    const queue = recordingQueue();
    await later(() => requestFactExtraction(org.ctx, queue, brandId, rival.id));
    await run("competitors.extract-facts", queue.sent);
    expect((await getCompetitorFacts(org.ctx, brandId)).pages[0]?.extraction).toMatchObject({
      status: "extracted",
      factsFound: 4,
    });
  });

  it("enforces permissions, configuration and tenancy", async () => {
    const rival = await watch("rival", "https://rival.io/features");
    const viewerUser = await seedUser("Viewer");
    await seedMembership(org.organizationId, viewerUser.id, "viewer");
    const viewer = await resolveTenantById(viewerUser.id, org.organizationId);
    expect((await getCompetitorFacts(viewer, brandId)).pages).toHaveLength(1);
    await expect(requestFactExtraction(viewer, recordingQueue(), brandId, rival.id)).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    setFactExtractorOverride(null);
    await expect(requestFactExtraction(org.ctx, recordingQueue(), brandId, rival.id)).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });
    const other = await createTenant("Other Org");
    await expect(getCompetitorFacts(other.ctx, brandId)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});
