import {
  FixtureFactExtractor,
  setFactExtractorOverride,
  setTextEmbedderOverride,
  type TextEmbedder,
} from "@acknowleg/answer-engines";
import { getOwnerDb, resetDatabase, seedMembership, seedUser } from "@acknowleg/db/testing";
import { createBrand } from "@acknowleg/domain/brands";
import {
  addWatchedPage,
  createCompetitor,
  getFeatureMatrix,
  requestFeatureComparison,
} from "@acknowleg/domain/competitors";
import { JOB_REGISTRATIONS } from "@acknowleg/domain/jobs";
import { setWebsiteFetcherOverride } from "@acknowleg/domain/website";
import { executeDelivery, type JobEnvelope } from "@acknowleg/jobs";
import { resolveTenantById } from "@acknowleg/tenancy";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createTenant, type TenantFixture } from "../setup/fixtures";
import { recordingQueue } from "../setup/recording-queue";

/** Features about the same capability share a direction, so the expected groups are exact. */
class KeywordEmbedder implements TextEmbedder {
  readonly engine = "test";
  readonly model = "keyword-test";
  readonly dimensions = 3;
  texts: string[] = [];
  embed(texts: string[]) {
    this.texts.push(...texts);
    return Promise.resolve(
      texts.map((t) => (/funnel/i.test(t) ? [1, 0, 0] : /retention/i.test(t) ? [0, 1, 0] : [0, 0, 1])),
    );
  }
}

const encode = (text: string) => new TextEncoder().encode(text);
const registrationFor = (name: string) => JOB_REGISTRATIONS.find((r) => r.definition.name === name)!;
const page = (items: string[]) =>
  `<html><body><main><h1>Features</h1>${items.map((i) => `<li>${i}</li>`).join("")}</main></body></html>`;
const html: Record<string, string> = {
  "rival.io": page(["Funnel analysis tools", "Session replay for apps"]),
  "stellar.dev": page(["Funnel conversion reports", "Cohort retention charts"]),
};

let org: TenantFixture;
let brandId: string;
let embedder: KeywordEmbedder;
let minutes = 0;

async function run(job: string, envelopes: JobEnvelope[]) {
  for (const envelope of envelopes)
    await executeDelivery(registrationFor(job), envelope, { retryCount: 0, retryLimit: 1 });
}

async function compare() {
  minutes += 1;
  vi.spyOn(Date, "now").mockReturnValue(Date.now() + minutes * 61_000);
  const queue = recordingQueue();
  try {
    await requestFeatureComparison(org.ctx, queue, brandId);
  } finally {
    vi.restoreAllMocks();
  }
  await run("competitors.group-features", queue.sent);
}

beforeEach(async () => {
  await resetDatabase();
  setWebsiteFetcherOverride(async (url) =>
    url.endsWith("/robots.txt")
      ? { status: 404, finalUrl: url, body: encode("") }
      : { status: 200, finalUrl: url, body: encode(html[new URL(url).hostname] ?? "") },
  );
  setFactExtractorOverride(new FixtureFactExtractor());
  embedder = new KeywordEmbedder();
  setTextEmbedderOverride(embedder);
  org = await createTenant("Matrix Org");
  brandId = (await createBrand(org.ctx, { name: "Acme", domain: "acme.com" })).id;
  for (const [name, domain] of [
    ["Rival", "rival.io"],
    ["Stellar", "stellar.dev"],
  ] as const) {
    const competitorId = (await createCompetitor(org.ctx, brandId, { name, domain })).id;
    const queue = recordingQueue();
    await addWatchedPage(org.ctx, queue, brandId, {
      competitorId,
      url: `https://${domain}/features`,
      kind: "features",
    });
    await run("competitors.check-page", queue.sent);
  }
});

afterEach(() => {
  setWebsiteFetcherOverride(undefined);
  setFactExtractorOverride(undefined);
  setTextEmbedderOverride(undefined);
});

describe("feature comparison", () => {
  it("groups competitors' features by meaning with their evidence and reuses cached embeddings", async () => {
    await compare();
    const matrix = await getFeatureMatrix(org.ctx, brandId);
    expect(matrix.competitors.map((c) => c.name)).toEqual(["Rival", "Stellar"]);
    expect(matrix.shared.map((g) => [g.name, g.competitors, g.members.map((m) => [m.name, m.line])])).toEqual([
      [
        "Funnel analysis tools",
        2,
        [
          ["Funnel analysis tools", 2],
          ["Funnel conversion reports", 2],
        ],
      ],
    ]);
    expect(matrix.unique.map((g) => g.name).sort()).toEqual(["Cohort retention charts", "Session replay for apps"]);
    expect(matrix.latest?.output).toMatchObject({ features: 4, embedded: 4, groups: 3, shared: 1, threshold: 0.88 });
    expect(await getOwnerDb().usageEvent.findFirst({ where: { meter: "embedding.texts" } })).toMatchObject({
      quantity: 4,
    });

    embedder.texts = [];
    await compare();
    expect(embedder.texts).toEqual([]);
    expect((await getFeatureMatrix(org.ctx, brandId)).shared).toHaveLength(1);
  });

  it("enforces permissions, configuration and tenancy", async () => {
    await compare();
    const viewerUser = await seedUser("Viewer");
    await seedMembership(org.organizationId, viewerUser.id, "viewer");
    const viewer = await resolveTenantById(viewerUser.id, org.organizationId);
    expect((await getFeatureMatrix(viewer, brandId)).shared).toHaveLength(1);
    await expect(requestFeatureComparison(viewer, recordingQueue(), brandId)).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    setTextEmbedderOverride(null);
    await expect(requestFeatureComparison(org.ctx, recordingQueue(), brandId)).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });
    const other = await createTenant("Other Org");
    await expect(getFeatureMatrix(other.ctx, brandId)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});
