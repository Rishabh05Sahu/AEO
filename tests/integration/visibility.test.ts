import {
  AnswerEngineError,
  FixtureAdapter,
  setAnswerEngineOverride,
  type AnswerEngineAdapter,
} from "@acknowleg/answer-engines";
import { getOwnerDb, resetDatabase } from "@acknowleg/db/testing";
import { createBrand } from "@acknowleg/domain/brands";
import { createCompetitor } from "@acknowleg/domain/competitors";
import { JOB_REGISTRATIONS } from "@acknowleg/domain/jobs";
import { createPrompt } from "@acknowleg/domain/prompts";
import { getAnswerEvidence, getVisibilityOverview, requestPromptRuns } from "@acknowleg/domain/visibility";
import { executeDelivery, type JobEnvelope } from "@acknowleg/jobs";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createTenant, type TenantFixture } from "../setup/fixtures";
import { recordingQueue } from "../setup/recording-queue";

const registration = JOB_REGISTRATIONS.find((r) => r.definition.name === "visibility.run-prompt");
if (!registration) throw new Error("run-prompt job not registered");

const fixture = new FixtureAdapter((input) => ({
  text: input.prompt.includes("cheap")
    ? "Budget picks: Rival Insights first, then Acme (acme.com)."
    : "Acme Analytics leads for funnels; Rival is also popular.",
  citations: [
    { url: "https://www.acme.com/pricing", title: "Acme pricing", inline: true },
    { url: "https://g2.com/compare", title: "G2", inline: false },
  ],
}));

let org: TenantFixture;
let brandId: string;
let queue: ReturnType<typeof recordingQueue>;

async function deliverAll(retryCount = 0) {
  for (const envelope of queue.sent) {
    await executeDelivery(registration!, envelope, { retryCount, retryLimit: 2 });
  }
}

beforeEach(async () => {
  await resetDatabase();
  setAnswerEngineOverride([fixture]);
  org = await createTenant("Visibility Org");
  const brand = await createBrand(org.ctx, { name: "Acme", domain: "acme.com", aliases: ["Acme Analytics"] });
  brandId = brand.id;
  await createCompetitor(org.ctx, brandId, { name: "Rival", domain: "rival.io", aliases: ["Rival Insights"] });
  await createPrompt(org.ctx, brandId, { text: "best product analytics tools" });
  await createPrompt(org.ctx, brandId, { text: "cheap analytics tools" });
  queue = recordingQueue();
});

afterEach(() => setAnswerEngineOverride(undefined));

describe("prompt monitoring pipeline", () => {
  it("runs prompts, stores evidence with provenance and computes metrics", async () => {
    expect(await requestPromptRuns(org.ctx, queue, brandId)).toEqual({ queued: 2 });
    await deliverAll();

    const owner = getOwnerDb();
    const snapshots = await owner.answerSnapshot.findMany({ include: { mentions: true, citations: true } });
    expect(snapshots).toHaveLength(2);
    expect(snapshots.every((s) => s.collectionMethod === "fixture" && s.rawStorageKey.includes("/answers/"))).toBe(
      true,
    );
    expect(await owner.usageEvent.count({ where: { meter: "answer_engine.call" } })).toBe(2);
    expect(await owner.promptRun.count({ where: { status: "succeeded" } })).toBe(2);

    const overview = await getVisibilityOverview(org.ctx, brandId);
    expect(overview.totalAnswers).toBe(2);
    const [acme, rival] = overview.entities;
    expect(acme).toMatchObject({ name: "Acme", mentionRate: 1, shareOfVoice: 0.5, averagePosition: 1.5 });
    expect(rival).toMatchObject({ name: "Rival", mentionRate: 1, averagePosition: 1.5 });
    expect(overview.topDomains[0]).toMatchObject({ domain: "acme.com", owner: "brand", citations: 2 });

    const evidence = await getAnswerEvidence(org.ctx, snapshots[0]!.id);
    expect(evidence.answerText.length).toBeGreaterThan(0);
    expect(evidence.citations.map((c) => c.inline)).toEqual([true, false]);
  });

  it("does not call the engine again when a delivery is repeated", async () => {
    await requestPromptRuns(org.ctx, queue, brandId);
    await deliverAll();
    await deliverAll();
    expect(await getOwnerDb().answerSnapshot.count()).toBe(2);
    expect(await getOwnerDb().usageEvent.count()).toBe(2);
  });

  it("refuses runs beyond the monthly call budget", async () => {
    await getOwnerDb().entitlement.create({
      data: { organizationId: org.organizationId, key: "answer_engine.calls.monthly", limitValue: 1 },
    });
    await expect(requestPromptRuns(org.ctx, queue, brandId)).rejects.toMatchObject({ code: "CONFLICT" });
    expect(queue.sent).toHaveLength(0);
  });

  it("refuses to run when no engine is configured, and blocks viewers", async () => {
    await expect(requestPromptRuns({ ...org.ctx, role: "viewer" }, queue, brandId)).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    setAnswerEngineOverride([]);
    await expect(requestPromptRuns(org.ctx, queue, brandId)).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
  });

  it("fails a run permanently when the provider reports exhausted credits", async () => {
    const broke: AnswerEngineAdapter = {
      capabilities: fixture.capabilities,
      runPrompt: () =>
        Promise.reject(new AnswerEngineError("quota", "You have no credits remaining", "credit_balance_exhausted")),
      normalize: (raw) => fixture.normalize(raw),
    };
    setAnswerEngineOverride([broke]);
    await requestPromptRuns(org.ctx, queue, brandId);
    await deliverAll();
    const runs = await getOwnerDb().promptRun.findMany();
    expect(runs.every((r) => r.status === "failed" && r.errorMessage === "You have no credits remaining")).toBe(true);
    expect(await getOwnerDb().usageEvent.count()).toBe(0);
  });

  it("requeues transient failures and fails them on the final attempt", async () => {
    const flaky: AnswerEngineAdapter = {
      capabilities: fixture.capabilities,
      runPrompt: () => Promise.reject(new AnswerEngineError("unavailable", "overloaded")),
      normalize: (raw) => fixture.normalize(raw),
    };
    setAnswerEngineOverride([flaky]);
    await requestPromptRuns(org.ctx, queue, brandId);
    const [first] = queue.sent;
    await expect(executeDelivery(registration, first!, { retryCount: 0, retryLimit: 2 })).rejects.toThrow("overloaded");
    expect((await getOwnerDb().promptRun.findUniqueOrThrow({ where: { id: await runIdOf(first!) } })).status).toBe(
      "queued",
    );
    await executeDelivery(registration, first!, { retryCount: 2, retryLimit: 2 });
    expect((await getOwnerDb().promptRun.findUniqueOrThrow({ where: { id: await runIdOf(first!) } })).status).toBe(
      "failed",
    );
  });

  it("hides another organization's answers", async () => {
    await requestPromptRuns(org.ctx, queue, brandId);
    await deliverAll();
    const snapshot = await getOwnerDb().answerSnapshot.findFirstOrThrow();
    const other = await createTenant("Other Org");
    await expect(getAnswerEvidence(other.ctx, snapshot.id)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(getVisibilityOverview(other.ctx, brandId)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});

async function runIdOf(envelope: JobEnvelope): Promise<string> {
  const jobRun = await getOwnerDb().jobRun.findUniqueOrThrow({ where: { id: envelope.jobRunId } });
  return (jobRun.input as { promptRunId: string }).promptRunId;
}
