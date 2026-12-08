import {
  FixtureAdapter,
  FixtureSentimentAnalyzer,
  setAnswerEngineOverride,
  setSentimentAnalyzerOverride,
  type EntitySentiment,
  type SentimentRequest,
} from "@acknowleg/answer-engines";
import { withTenant } from "@acknowleg/db";
import { getOwnerDb, resetDatabase, seedMembership, seedUser } from "@acknowleg/db/testing";
import { createBrand } from "@acknowleg/domain/brands";
import { createCompetitor } from "@acknowleg/domain/competitors";
import { JOB_REGISTRATIONS } from "@acknowleg/domain/jobs";
import { createPrompt } from "@acknowleg/domain/prompts";
import {
  getAnswerEvidence,
  getSentimentOverview,
  requestPromptRuns,
  requestSentimentBackfill,
} from "@acknowleg/domain/visibility";
import { executeDelivery } from "@acknowleg/jobs";
import { resolveTenantById } from "@acknowleg/tenancy";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createTenant, type TenantFixture } from "../setup/fixtures";
import { recordingQueue } from "../setup/recording-queue";

const registrationFor = (name: string) => JOB_REGISTRATIONS.find((r) => r.definition.name === name)!;
const ANSWER = "Acme is easy to set up and great for small teams. Rival is powerful but expensive at scale.";

/** Acme: mixed, citing its own sentence, with one invented phrase; Rival: cites a segment that does not exist (dropped). */
const responder = (request: SentimentRequest): EntitySentiment[] =>
  request.entities.map((entity) =>
    entity.name === "Acme"
      ? { ref: entity.ref, label: "mixed", evidence: [1], descriptors: ["easy to set up", "industry leader"] }
      : { ref: entity.ref, label: "negative", evidence: [9], descriptors: [] },
  );

let org: TenantFixture;
let brandId: string;

async function runMonitoring() {
  const queue = recordingQueue();
  await requestPromptRuns(org.ctx, queue, brandId);
  for (const envelope of queue.sent) {
    await executeDelivery(registrationFor("visibility.run-prompt"), envelope, { retryCount: 0, retryLimit: 2 });
  }
}

async function runBackfill() {
  const queue = recordingQueue();
  await requestSentimentBackfill(org.ctx, queue, brandId);
  for (const envelope of queue.sent) {
    await executeDelivery(registrationFor("visibility.analyze-sentiment"), envelope, { retryCount: 0, retryLimit: 1 });
  }
}

beforeEach(async () => {
  await resetDatabase();
  setAnswerEngineOverride([new FixtureAdapter(() => ({ text: ANSWER, citations: [] }))]);
  setSentimentAnalyzerOverride(new FixtureSentimentAnalyzer(responder));
  org = await createTenant("Sentiment Org");
  brandId = (await createBrand(org.ctx, { name: "Acme", domain: "acme.com" })).id;
  await createCompetitor(org.ctx, brandId, { name: "Rival", domain: "rival.io" });
  await createPrompt(org.ctx, brandId, { text: "best analytics tools" });
});

afterEach(() => {
  setAnswerEngineOverride(undefined);
  setSentimentAnalyzerOverride(undefined);
});

describe("sentiment during monitoring", () => {
  it("stores only verified sentiment, meters the call and shows it on the evidence page", async () => {
    await runMonitoring();

    const rows = await getOwnerDb().answerSentiment.findMany();
    expect(rows.map((r) => [r.entityName, r.entityKey, r.label, r.descriptors])).toEqual([
      ["Acme", "brand", "mixed", ["easy to set up"]],
    ]);
    expect(rows[0]).toMatchObject({ engine: "fixture", classifierVersion: "sentiment-v3" });
    expect(await getOwnerDb().usageEvent.count()).toBe(2);

    const evidence = await getAnswerEvidence(org.ctx, rows[0]!.snapshotId);
    expect(evidence.sentiments.map((s) => s.excerpt)).toEqual(["Acme is easy to set up and great for small teams."]);
  });

  it("never fails the run when sentiment analysis fails", async () => {
    setSentimentAnalyzerOverride(
      new FixtureSentimentAnalyzer(() => {
        throw new Error("model unavailable");
      }),
    );
    await runMonitoring();
    expect(await getOwnerDb().promptRun.findFirst()).toMatchObject({ status: "succeeded" });
    expect(await getOwnerDb().answerSentiment.count()).toBe(0);
  });

  it("skips sentiment, without failing, when the monthly call limit is used up", async () => {
    await getOwnerDb().entitlement.create({
      data: { organizationId: org.organizationId, key: "answer_engine.calls.monthly", limitValue: 1 },
    });
    await runMonitoring();
    expect(await getOwnerDb().promptRun.findFirst()).toMatchObject({ status: "succeeded" });
    expect(await getOwnerDb().answerSentiment.count()).toBe(0);
    expect(await getOwnerDb().usageEvent.count()).toBe(1);
  });
});

describe("sentiment backfill and overview", () => {
  it("analyzes earlier answers once and summarizes them", async () => {
    setSentimentAnalyzerOverride(null);
    await runMonitoring();
    expect((await getSentimentOverview(org.ctx, brandId)).unanalyzed).toBe(1);

    setSentimentAnalyzerOverride(new FixtureSentimentAnalyzer(responder));
    await runBackfill();
    const overview = await getSentimentOverview(org.ctx, brandId);
    expect(overview).toMatchObject({ available: true, unanalyzed: 0, sources: ["fixture · fixture · sentiment-v3"] });
    expect(overview.entities.map((e) => [e.entityName, e.analyzed, e.counts.mixed])).toEqual([["Acme", 1, 1]]);
    expect(overview.descriptors).toEqual([{ phrase: "easy to set up", answers: 1 }]);
    expect(overview.concerns.map((c) => c.label)).toEqual(["mixed"]);
    expect(overview.latestBackfill).toMatchObject({ status: "succeeded", output: { analyzed: 1, failed: 0 } });

    await runBackfill();
    expect(await getOwnerDb().answerSentiment.count()).toBe(1);
  });

  it("enforces permissions, configuration and tenancy", async () => {
    await runMonitoring();
    const viewerUser = await seedUser("Viewer");
    await seedMembership(org.organizationId, viewerUser.id, "viewer");
    const viewer = await resolveTenantById(viewerUser.id, org.organizationId);
    expect((await getSentimentOverview(viewer, brandId)).entities).toHaveLength(1);
    await expect(requestSentimentBackfill(viewer, recordingQueue(), brandId)).rejects.toMatchObject({
      code: "FORBIDDEN",
    });

    setSentimentAnalyzerOverride(null);
    await expect(requestSentimentBackfill(org.ctx, recordingQueue(), brandId)).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });

    const other = await createTenant("Other Org");
    await expect(getSentimentOverview(other.ctx, brandId)).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(await withTenant(other.organizationId, (tx) => tx.answerSentiment.count())).toBe(0);
  });
});
