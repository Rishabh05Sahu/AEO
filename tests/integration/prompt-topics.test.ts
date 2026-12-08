import { setTextEmbedderOverride, type TextEmbedder } from "@acknowleg/answer-engines";
import { getOwnerDb, resetDatabase, seedMembership, seedUser } from "@acknowleg/db/testing";
import { createBrand } from "@acknowleg/domain/brands";
import { createCompetitor } from "@acknowleg/domain/competitors";
import { JOB_REGISTRATIONS } from "@acknowleg/domain/jobs";
import {
  createPrompt,
  getPromptTopics,
  mergeTopics,
  movePromptToTopic,
  renameTopic,
  requestTopicGrouping,
} from "@acknowleg/domain/prompts";
import { executeDelivery } from "@acknowleg/jobs";
import { resolveTenantById } from "@acknowleg/tenancy";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createTenant, type TenantFixture } from "../setup/fixtures";
import { recordingQueue } from "../setup/recording-queue";

/** Maps each prompt to a known direction by keyword, so the expected groups are exact. */
class KeywordEmbedder implements TextEmbedder {
  readonly engine = "test";
  readonly model = "keyword-test";
  readonly dimensions = 3;
  calls: string[][] = [];
  embed(texts: string[]): Promise<number[][]> {
    this.calls.push(texts);
    return Promise.resolve(
      texts.map((t) => (/retention|churn/i.test(t) ? [1, 0, 0] : /funnel|conversion/i.test(t) ? [0, 1, 0] : [0, 0, 1])),
    );
  }
}

const registration = JOB_REGISTRATIONS.find((r) => r.definition.name === "prompts.cluster-topics")!;
let org: TenantFixture;
let brandId: string;
let embedder: KeywordEmbedder;
const ids: Record<string, string> = {};

let minutes = 0;

/** Requests regrouping; each call is a minute later, past the 60-second request dedupe. */
async function group() {
  minutes += 1;
  const now = Date.now() + minutes * 61_000;
  vi.spyOn(Date, "now").mockReturnValue(now);
  const queue = recordingQueue();
  await requestTopicGrouping(org.ctx, queue, brandId);
  vi.restoreAllMocks();
  for (const envelope of queue.sent) await executeDelivery(registration, envelope, { retryCount: 0, retryLimit: 2 });
}

async function topicsByName() {
  const { topics } = await getPromptTopics(org.ctx, brandId);
  const name = (id: string) => Object.entries(ids).find(([, v]) => v === id)?.[0];
  return Object.fromEntries(topics.map((t) => [t.name, t.promptIds.map(name).sort()]));
}

beforeEach(async () => {
  await resetDatabase();
  embedder = new KeywordEmbedder();
  setTextEmbedderOverride(embedder);
  org = await createTenant("Topics Org");
  brandId = (await createBrand(org.ctx, { name: "Acme", domain: "acme.com" })).id;
  await createCompetitor(org.ctx, brandId, { name: "Rival" });
  const texts = {
    r1: "How to measure retention cohorts",
    r2: "Reduce churn and improve retention",
    f1: "Funnel conversion analysis for SaaS",
    f2: "Best funnel analysis tools vs Rival",
    x1: "Session replay for mobile apps",
  };
  for (const [key, text] of Object.entries(texts)) ids[key] = (await createPrompt(org.ctx, brandId, { text })).id;
});

afterEach(() => {
  setTextEmbedderOverride(undefined);
  vi.restoreAllMocks();
});

describe("topic grouping", () => {
  it("groups similar prompts, names topics from shared words and caches embeddings", async () => {
    await group();
    expect(await topicsByName()).toEqual({ Retention: ["r1", "r2"], "Funnel, analysis": ["f1", "f2"] });
    const { latest } = await getPromptTopics(org.ctx, brandId);
    expect(latest?.output).toMatchObject({ model: "keyword-test", prompts: 5, embedded: 5, topics: 2, ungrouped: 1 });
    expect(await getOwnerDb().usageEvent.findFirst()).toMatchObject({ meter: "embedding.texts", quantity: 5 });

    await createPrompt(org.ctx, brandId, { text: "Churn benchmarks for B2B" });
    embedder.calls = [];
    await group();
    expect(embedder.calls).toEqual([["Churn benchmarks for B2B"]]);
    // The automatic name follows the members: "churn" is now shared by two prompts.
    const retention = (await getPromptTopics(org.ctx, brandId)).topics.find((t) => t.promptIds.includes(ids.r1!));
    expect(retention).toMatchObject({ name: "Retention, churn", nameSource: "auto" });
    expect(retention?.promptIds).toHaveLength(3);
  });

  it("keeps renamed names and manual moves through regrouping", async () => {
    await group();
    const { topics } = await getPromptTopics(org.ctx, brandId);
    const retention = topics.find((t) => t.name === "Retention")!;
    await renameTopic(org.ctx, brandId, retention.id, { name: "Keeping customers" });
    await movePromptToTopic(org.ctx, brandId, ids.x1!, { destination: retention.id });
    await movePromptToTopic(org.ctx, brandId, ids.f2!, { destination: "none" });

    await group();
    expect(await topicsByName()).toEqual({ "Keeping customers": ["r1", "r2", "x1"] });

    await movePromptToTopic(org.ctx, brandId, ids.f2!, { destination: "auto" });
    await group();
    expect(await topicsByName()).toEqual({
      "Keeping customers": ["r1", "r2", "x1"],
      "Funnel, analysis": ["f1", "f2"],
    });
  });

  it("splits a prompt into a new topic and merges topics", async () => {
    await group();
    await movePromptToTopic(org.ctx, brandId, ids.r1!, { destination: "new" });
    const { topics } = await getPromptTopics(org.ctx, brandId);
    const split = topics.find((t) => t.promptIds.includes(ids.r1!))!;
    expect(split).toMatchObject({ name: "How to measure retention cohorts", nameSource: "user" });

    const funnel = topics.find((t) => t.name === "Funnel, analysis")!;
    await mergeTopics(org.ctx, brandId, split.id, { targetId: funnel.id });
    expect((await topicsByName())["Funnel, analysis"]).toEqual(["f1", "f2", "r1"]);
    await expect(mergeTopics(org.ctx, brandId, funnel.id, { targetId: funnel.id })).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });
  });

  it("enforces permissions, configuration and tenancy", async () => {
    await group();
    const viewerUser = await seedUser("Viewer");
    await seedMembership(org.organizationId, viewerUser.id, "viewer");
    const viewer = await resolveTenantById(viewerUser.id, org.organizationId);
    const { topics } = await getPromptTopics(viewer, brandId);
    expect(topics).toHaveLength(2);
    await expect(renameTopic(viewer, brandId, topics[0]!.id, { name: "X" })).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    await expect(requestTopicGrouping(viewer, recordingQueue(), brandId)).rejects.toMatchObject({ code: "FORBIDDEN" });

    const other = await createTenant("Other Org");
    await expect(getPromptTopics(other.ctx, brandId)).rejects.toMatchObject({ code: "NOT_FOUND" });
    const otherBrand = (await createBrand(other.ctx, { name: "Other", domain: "other.com" })).id;
    const otherPrompt = (await createPrompt(other.ctx, otherBrand, { text: "Other retention question" })).id;
    await expect(
      movePromptToTopic(other.ctx, otherBrand, otherPrompt, { destination: topics[0]!.id }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });

    setTextEmbedderOverride(null);
    await expect(requestTopicGrouping(org.ctx, recordingQueue(), brandId)).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });
  });
});
