import { FixtureAdapter, setAnswerEngineOverride, type FixtureAnswer } from "@acknowleg/answer-engines";
import { withTenant } from "@acknowleg/db";
import { getOwnerDb, resetDatabase } from "@acknowleg/db/testing";
import { createBrand } from "@acknowleg/domain/brands";
import { createCompetitor } from "@acknowleg/domain/competitors";
import { JOB_REGISTRATIONS } from "@acknowleg/domain/jobs";
import { createPrompt } from "@acknowleg/domain/prompts";
import { listRecentChanges, requestPromptRuns } from "@acknowleg/domain/visibility";
import { executeDelivery } from "@acknowleg/jobs";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createTenant, type TenantFixture } from "../setup/fixtures";
import { recordingQueue } from "../setup/recording-queue";

const registration = JOB_REGISTRATIONS.find((r) => r.definition.name === "visibility.run-prompt");
if (!registration) throw new Error("run-prompt job not registered");

let answer: FixtureAnswer;
let org: TenantFixture;
let brandId: string;

/** Runs monitoring once with the current fixture answer and processes the queued job. */
async function runOnce() {
  const queue = recordingQueue();
  await requestPromptRuns(org.ctx, queue, brandId);
  for (const envelope of queue.sent) await executeDelivery(registration!, envelope, { retryCount: 0, retryLimit: 2 });
}

beforeEach(async () => {
  await resetDatabase();
  answer = {
    text: "Acme is the top pick, Rival is second.",
    citations: [{ url: "https://g2.com/acme", title: null, inline: true }],
  };
  setAnswerEngineOverride([new FixtureAdapter(() => answer)]);
  org = await createTenant("Change Org");
  brandId = (await createBrand(org.ctx, { name: "Acme", domain: "acme.com" })).id;
  await createCompetitor(org.ctx, brandId, { name: "Rival" });
  await createCompetitor(org.ctx, brandId, { name: "Newcomer" });
  await createPrompt(org.ctx, brandId, { text: "best analytics tools" });
});

afterEach(() => setAnswerEngineOverride(undefined));

describe("answer change detection", () => {
  it("records nothing for the first answer or when only wording changes", async () => {
    await runOnce();
    answer = { ...answer, text: "Top pick: Acme. Runner-up: Rival." };
    await runOnce();
    expect(await getOwnerDb().answerChange.count()).toBe(0);
  });

  it("records the brand dropping out, with competitor and source changes", async () => {
    await runOnce();
    answer = {
      text: "Newcomer leads, followed by Rival.",
      citations: [{ url: "https://capterra.com/x", title: null, inline: true }],
    };
    await runOnce();

    const [change] = await listRecentChanges(org.ctx, brandId);
    expect(change).toMatchObject({
      kind: "brand_lost",
      engine: "fixture",
      brandPositionBefore: 1,
      brandPositionAfter: null,
      competitorsAdded: ["Newcomer"],
      competitorsRemoved: [],
      domainsAdded: ["capterra.com"],
      domainsRemoved: ["g2.com"],
      promptText: "best analytics tools",
    });
  });

  it("keeps changes private to the organization and immutable for the application", async () => {
    await runOnce();
    answer = { text: "Rival only.", citations: [] };
    await runOnce();
    const other = await createTenant("Other Org");
    await expect(listRecentChanges(other.ctx, brandId)).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(await withTenant(other.organizationId, (tx) => tx.answerChange.count())).toBe(0);
    await expect(
      withTenant(org.organizationId, (tx) => tx.answerChange.updateMany({ data: { brandPositionAfter: 1 } })),
    ).rejects.toThrow(/permission denied/i);
  });
});
