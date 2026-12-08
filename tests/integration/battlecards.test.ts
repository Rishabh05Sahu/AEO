import {
  FixtureAdapter,
  FixtureBattlecardWriter,
  FixturePricingExtractor,
  setAnswerEngineOverride,
  setBattlecardWriterOverride,
  setPricingExtractorOverride,
} from "@acknowleg/answer-engines";
import { getOwnerDb, resetDatabase, seedMembership, seedUser } from "@acknowleg/db/testing";
import { createBrand } from "@acknowleg/domain/brands";
import { addWatchedPage, createCompetitor, getBattlecard, requestBattlecard } from "@acknowleg/domain/competitors";
import { JOB_REGISTRATIONS } from "@acknowleg/domain/jobs";
import { createPrompt } from "@acknowleg/domain/prompts";
import { requestPromptRuns } from "@acknowleg/domain/visibility";
import { setWebsiteFetcherOverride } from "@acknowleg/domain/website";
import { executeDelivery } from "@acknowleg/jobs";
import { resolveTenantById } from "@acknowleg/tenancy";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createTenant, type TenantFixture } from "../setup/fixtures";
import { recordingQueue } from "../setup/recording-queue";

const encode = (text: string) => new TextEncoder().encode(text);
const registrationFor = (name: string) => JOB_REGISTRATIONS.find((r) => r.definition.name === name)!;
let org: TenantFixture;
let brandId: string;
let rivalId: string;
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
  for (const envelope of queue.sent)
    await executeDelivery(registrationFor(job), envelope, { retryCount: 0, retryLimit: 1 });
}

const generate = (competitorId = rivalId) =>
  deliver("competitors.battlecard", (q) => requestBattlecard(org.ctx, q, brandId, competitorId));

beforeEach(async () => {
  await resetDatabase();
  setAnswerEngineOverride([
    new FixtureAdapter((input) => ({
      text: input.prompt.includes("cheap") ? "Teams pick Rival for price." : "Acme and Rival are both solid.",
      citations: [],
    })),
  ]);
  setWebsiteFetcherOverride(async (url) =>
    url.endsWith("/robots.txt")
      ? { status: 404, finalUrl: url, body: encode("") }
      : { status: 200, finalUrl: url, body: encode("<main><h1>Pricing</h1><h2>Pro</h2><p>$49/month</p></main>") },
  );
  setPricingExtractorOverride(new FixturePricingExtractor());
  setBattlecardWriterOverride(new FixtureBattlecardWriter());
  org = await createTenant("Battlecard Org");
  brandId = (await createBrand(org.ctx, { name: "Acme", domain: "acme.com" })).id;
  rivalId = (await createCompetitor(org.ctx, brandId, { name: "Rival", domain: "rival.io" })).id;
  await createPrompt(org.ctx, brandId, { text: "cheap analytics tools" });
  await createPrompt(org.ctx, brandId, { text: "best analytics tools" });
  await deliver("visibility.run-prompt", (q) => requestPromptRuns(org.ctx, q, brandId));
  await deliver("competitors.check-page", (q) =>
    addWatchedPage(org.ctx, q, brandId, { competitorId: rivalId, url: "https://rival.io/pricing", kind: "pricing" }),
  );
});

afterEach(() => {
  setAnswerEngineOverride(undefined);
  setWebsiteFetcherOverride(undefined);
  setPricingExtractorOverride(undefined);
  setBattlecardWriterOverride(undefined);
});

describe("battlecards", () => {
  it("builds an evidence pack from stored data and keeps only verified, cited bullets", async () => {
    await generate();
    const { card } = await getBattlecard(org.ctx, brandId, rivalId);
    expect(card).toMatchObject({ status: "ready", engine: "fixture", writerVersion: "battlecard-v1" });
    expect(card!.evidence.map((e) => e.text)).toEqual([
      "In the last 30 days, Rival was mentioned in 100% of 2 AI answers to tracked prompts; Acme in 50%.",
      'For the prompt "cheap analytics tools", Rival was mentioned without Acme in 1 of 1 answers.',
      `Rival's pricing page lists the plan "Pro": "$49/month".`,
    ]);
    expect(card!.evidence[2]?.link).toBe("https://rival.io/pricing");
    expect(card!.sections).toEqual([
      { section: "summary", bullets: card!.evidence.map((e) => ({ section: "summary", text: e.text, cites: [e.id] })) },
    ]);
    const run = await getOwnerDb().jobRun.findFirstOrThrow({ where: { jobName: "competitors.battlecard" } });
    expect(await getOwnerDb().usageEvent.count({ where: { meter: "answer_engine.call", jobRunId: run.id } })).toBe(1);
  });

  it("drops bullets with invented numbers or no valid citation", async () => {
    setBattlecardWriterOverride(
      new FixtureBattlecardWriter(() => [
        { section: "pricing", text: "Pro costs $49 per month.", cites: ["E3"] },
        { section: "pricing", text: "Pro costs $39 per month.", cites: ["E3"] },
        { section: "summary", text: "Rival is the market leader.", cites: [] },
        { section: "talk_track", text: "Rival wins cheap-tool prompts; lead with value.", cites: ["E2", "E99"] },
      ]),
    );
    await generate();
    const { card } = await getBattlecard(org.ctx, brandId, rivalId);
    expect(card!.sections.map((s) => [s.section, s.bullets.map((b) => [b.text, b.cites])])).toEqual([
      ["pricing", [["Pro costs $49 per month.", ["E3"]]]],
      ["talk_track", [["Rival wins cheap-tool prompts; lead with value.", ["E2"]]]],
    ]);
    expect(card!.dropped).toMatchObject({ unsupported_number: 1, no_valid_citation: 1 });
  });

  it("records insufficient evidence without calling the model", async () => {
    const quietId = (await createCompetitor(org.ctx, brandId, { name: "Quiet" })).id;
    await generate(quietId);
    const { card } = await getBattlecard(org.ctx, brandId, quietId);
    expect(card).toMatchObject({ status: "insufficient_evidence", sections: [] });
    expect(card!.evidence).toHaveLength(1);
  });

  it("enforces permissions, configuration and tenancy", async () => {
    await generate();
    const viewerUser = await seedUser("Viewer");
    await seedMembership(org.organizationId, viewerUser.id, "viewer");
    const viewer = await resolveTenantById(viewerUser.id, org.organizationId);
    expect((await getBattlecard(viewer, brandId, rivalId)).card?.status).toBe("ready");
    await expect(requestBattlecard(viewer, recordingQueue(), brandId, rivalId)).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    setBattlecardWriterOverride(null);
    await expect(requestBattlecard(org.ctx, recordingQueue(), brandId, rivalId)).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });
    const other = await createTenant("Other Org");
    await expect(getBattlecard(other.ctx, brandId, rivalId)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});
