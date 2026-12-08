import {
  FixtureAdapter,
  FixtureEntityExtractor,
  setAnswerEngineOverride,
  setEntityExtractorOverride,
} from "@acknowleg/answer-engines";
import { getOwnerDb, resetDatabase, seedMembership, seedUser } from "@acknowleg/db/testing";
import { createBrand } from "@acknowleg/domain/brands";
import {
  createCompetitor,
  dismissSuggestedCompetitor,
  getCompetitorSuggestions,
  listCompetitors,
  requestCompetitorDiscovery,
  trackSuggestedCompetitor,
} from "@acknowleg/domain/competitors";
import { JOB_REGISTRATIONS } from "@acknowleg/domain/jobs";
import { createPrompt } from "@acknowleg/domain/prompts";
import { requestPromptRuns } from "@acknowleg/domain/visibility";
import { executeDelivery } from "@acknowleg/jobs";
import { resolveTenantById } from "@acknowleg/tenancy";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createTenant, type TenantFixture } from "../setup/fixtures";
import { recordingQueue } from "../setup/recording-queue";

const registrationFor = (name: string) => JOB_REGISTRATIONS.find((r) => r.definition.name === name)!;
let org: TenantFixture;
let brandId: string;
let minutes = 0;

async function deliver(job: string, request: (queue: ReturnType<typeof recordingQueue>) => Promise<unknown>) {
  minutes += 1;
  vi.spyOn(Date, "now").mockReturnValue(Date.now() + minutes * 61_000);
  const queue = recordingQueue();
  try {
    await request(queue);
  } finally {
    vi.restoreAllMocks();
  }
  for (const envelope of queue.sent) {
    await executeDelivery(registrationFor(job), envelope, { retryCount: 0, retryLimit: 1 });
  }
}

const discover = () => deliver("competitors.discover", (q) => requestCompetitorDiscovery(org.ctx, q, brandId));

beforeEach(async () => {
  await resetDatabase();
  setAnswerEngineOverride([
    new FixtureAdapter((input) => ({
      text: input.prompt.includes("cheap")
        ? "Acme is fine. Teams also try Stellar and Rival.\nMany prefer Stellar for price."
        : "Most teams pick Stellar. Some use Nimbus.",
      citations: [],
    })),
  ]);
  setEntityExtractorOverride(new FixtureEntityExtractor());
  org = await createTenant("Discovery Org");
  brandId = (await createBrand(org.ctx, { name: "Acme", domain: "acme.com" })).id;
  await createCompetitor(org.ctx, brandId, { name: "Rival", domain: "rival.io" });
  await createPrompt(org.ctx, brandId, { text: "cheap analytics tools" });
  await createPrompt(org.ctx, brandId, { text: "best analytics tools" });
  await deliver("visibility.run-prompt", (q) => requestPromptRuns(org.ctx, q, brandId));
});

afterEach(() => {
  setAnswerEngineOverride(undefined);
  setEntityExtractorOverride(undefined);
});

describe("competitor discovery", () => {
  it("ranks untracked companies by the answers naming them, with evidence, and scans each answer once", async () => {
    await discover();
    const result = await getCompetitorSuggestions(org.ctx, brandId);
    expect(result).toMatchObject({ scannedAnswers: 2, totalAnswers: 2, latest: { status: "succeeded" } });
    expect(result.suggestions.map((s) => [s.name, s.answers, s.engines])).toEqual([
      ["Stellar", 2, ["fixture"]],
      ["Nimbus", 1, ["fixture"]],
    ]);
    expect(result.suggestions[1]?.excerpt).toBe("Some use Nimbus.");

    const calls = await getOwnerDb().usageEvent.count({ where: { meter: "answer_engine.call" } });
    await discover();
    expect(await getOwnerDb().usageEvent.count({ where: { meter: "answer_engine.call" } })).toBe(calls);
  });

  it("tracks or dismisses a suggestion for good", async () => {
    await discover();
    await trackSuggestedCompetitor(org.ctx, brandId, { key: "stellar", name: "Stellar" });
    expect((await listCompetitors(org.ctx, brandId)).map((c) => c.name).sort()).toEqual(["Rival", "Stellar"]);
    await dismissSuggestedCompetitor(org.ctx, brandId, { key: "nimbus", name: "Nimbus" });
    expect((await getCompetitorSuggestions(org.ctx, brandId)).suggestions).toEqual([]);
    await expect(
      dismissSuggestedCompetitor(org.ctx, brandId, { key: "unknown", name: "Unknown" }),
    ).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });

  it("records failed scans and retries them on the next run", async () => {
    setEntityExtractorOverride(
      new FixtureEntityExtractor(() => {
        throw new Error("model unavailable");
      }),
    );
    await discover();
    expect(await getOwnerDb().answerEntityScan.count({ where: { status: "failed" } })).toBe(2);
    setEntityExtractorOverride(new FixtureEntityExtractor());
    await discover();
    expect(await getOwnerDb().answerEntityScan.count({ where: { status: "scanned" } })).toBe(2);
  });

  it("enforces permissions, configuration and tenancy", async () => {
    await discover();
    const viewerUser = await seedUser("Viewer");
    await seedMembership(org.organizationId, viewerUser.id, "viewer");
    const viewer = await resolveTenantById(viewerUser.id, org.organizationId);
    expect((await getCompetitorSuggestions(viewer, brandId)).suggestions).toHaveLength(2);
    await expect(trackSuggestedCompetitor(viewer, brandId, { key: "stellar", name: "Stellar" })).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    setEntityExtractorOverride(null);
    await expect(requestCompetitorDiscovery(org.ctx, recordingQueue(), brandId)).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });
    const other = await createTenant("Other Org");
    await expect(getCompetitorSuggestions(other.ctx, brandId)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});
