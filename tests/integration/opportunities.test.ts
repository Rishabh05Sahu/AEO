import { FixtureAdapter, setAnswerEngineOverride } from "@acknowleg/answer-engines";
import { getOwnerDb, resetDatabase, seedMembership, seedUser } from "@acknowleg/db/testing";
import { createBrand } from "@acknowleg/domain/brands";
import { createCompetitor } from "@acknowleg/domain/competitors";
import { JOB_REGISTRATIONS } from "@acknowleg/domain/jobs";
import {
  addProjectComment,
  addTask,
  convertOpportunity,
  decideOpportunity,
  getProject,
  listOpportunities,
  requestDetection,
  updateTask,
} from "@acknowleg/domain/opportunities";
import { createPrompt } from "@acknowleg/domain/prompts";
import { requestPromptRuns } from "@acknowleg/domain/visibility";
import { executeDelivery } from "@acknowleg/jobs";
import { resolveTenantById, type TenantContext } from "@acknowleg/tenancy";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createTenant, type TenantFixture } from "../setup/fixtures";
import { recordingQueue } from "../setup/recording-queue";

const DAY = 86_400_000;
const T0 = new Date("2026-11-20T09:00:00Z").getTime();
let org: TenantFixture;
let member: TenantContext;
let brandId: string;
let answer = { text: "", citations: [] as { url: string; title: string | null; inline: boolean }[] };
let clock = T0;

async function deliverAll(queue: ReturnType<typeof recordingQueue>) {
  for (const envelope of queue.sent) {
    const { jobName } = await getOwnerDb().jobRun.findUniqueOrThrow({ where: { id: envelope.jobRunId } });
    const registration = JOB_REGISTRATIONS.find((r) => r.definition.name === jobName)!;
    await executeDelivery(registration, envelope, { retryCount: 0, retryLimit: 1 });
  }
}

/** Runs monitoring `times` times at `day` (days after T0), a few minutes apart. */
async function monitorOn(day: number, times: number) {
  for (let i = 0; i < times; i++) {
    clock = T0 + day * DAY + i * 5 * 60_000;
    vi.setSystemTime(clock);
    const queue = recordingQueue();
    await requestPromptRuns(org.ctx, queue, brandId);
    await deliverAll(queue);
  }
}

async function detect(day: number) {
  vi.setSystemTime(T0 + day * DAY);
  const queue = recordingQueue();
  await requestDetection(member, queue, brandId);
  await deliverAll(queue);
  return (await listOpportunities(org.ctx, brandId)).opportunities;
}

beforeEach(async () => {
  await resetDatabase();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(T0);
  setAnswerEngineOverride([new FixtureAdapter(() => answer)]);
  org = await createTenant("Opportunity Org");
  const user = await seedUser("Marketer");
  await seedMembership(org.organizationId, user.id, "member");
  member = await resolveTenantById(user.id, org.organizationId);
  brandId = (await createBrand(org.ctx, { name: "Acme", domain: "acme.com" })).id;
  await createCompetitor(org.ctx, brandId, { name: "Rival", domain: "rival.io" });
  await createPrompt(org.ctx, brandId, { text: "best analytics tool for startups" });
  await createPrompt(org.ctx, brandId, { text: "acme alternatives" });
});

afterEach(() => {
  vi.useRealTimers();
  setAnswerEngineOverride(undefined);
});

const winning = {
  text: "Acme is a great analytics tool. Rival is another option.",
  citations: [{ url: "https://acme.com/pricing", title: null, inline: true }],
};
const losing = {
  text: "Rival is the best analytics tool for startups.",
  citations: [{ url: "https://www.g2.com/products/rival", title: null, inline: true }],
};

describe("opportunities and projects", () => {
  it("detects a visibility loss from two weeks of answers, converts it with a baseline and measures the result", async () => {
    answer = winning;
    await monitorOn(0, 5); // 10 answers (2 prompts × 5)
    answer = losing;
    await monitorOn(8, 5);

    const found = await detect(10);
    const byType = Object.fromEntries(
      found.map((o) => [o.type === "high_intent_prompt" ? `${o.type}:${o.title}` : o.type, o]),
    );
    expect(byType.visibility_decline).toMatchObject({
      status: "open",
      title: "AI mentions of your brand fell from 100% to 0%",
      score: 100,
      detectorVersion: "detectors-v1",
    });
    expect(byType.competitor_gain).toBeUndefined(); // Rival was already in every answer.
    expect(byType.citation_loss).toMatchObject({ title: "Answers cite acme.com less: 100% → 0% of answers" });
    expect(byType.publisher).toMatchObject({ key: "domain:g2.com", score: 100 });
    // Over 30 days each prompt has 5 winning and 5 losing answers (50%): not under half, so no high-intent opportunity.
    expect(Object.keys(byType).filter((k) => k.startsWith("high_intent_prompt"))).toEqual([]);
    expect(await getOwnerDb().notification.count({ where: { kind: "opportunity.new" } })).toBeGreaterThan(0);

    // Re-detecting does not duplicate.
    expect((await detect(10)).length).toBe(found.length);

    const project = await convertOpportunity(member, brandId, byType.visibility_decline!.id);
    let detail = await getProject(org.ctx, brandId, project.id);
    expect(detail.tasks).toMatchObject([{ title: byType.visibility_decline!.suggestion, status: "todo" }]);
    // Baseline over the 14 days before conversion: 10 answers with the brand, 10 without.
    expect(detail.results).toMatchObject([
      { label: "Brand mention rate", baselineValue: 0.5, baselineAnswers: 20, windowDays: 14 },
    ]);
    expect(detail.opportunities).toHaveLength(1);

    await addTask(member, brandId, project.id, {
      title: "Publish a comparison page",
      assigneeId: member.userId,
      dueDate: "2026-12-15",
    });
    detail = await getProject(org.ctx, brandId, project.id);
    await updateTask(member, brandId, project.id, detail.tasks[1]!.id, { status: "done" });
    await addProjectComment(member, brandId, project.id, { body: "Draft is in Content Studio." });

    // A week later the brand is back in every answer.
    answer = winning;
    await monitorOn(17, 5);
    vi.setSystemTime(T0 + 18 * DAY);
    detail = await getProject(org.ctx, brandId, project.id);
    // Same definition, last 14 days: 10 losing answers (day 8) + 10 winning (day 17).
    expect(detail.results[0]).toMatchObject({ currentValue: 0.5, currentAnswers: 20, change: 0 });
    expect(detail.tasks[1]).toMatchObject({ status: "done", assignee: "Marketer" });
    expect(detail.comments).toMatchObject([{ body: "Draft is in Content Studio.", author: "Marketer" }]);
    expect(detail.activity.map((a) => a.action)).toEqual(
      expect.arrayContaining(["created_from_opportunity", "metric_tracked", "task_added", "task_done", "commented"]),
    );

    // The citation loss no longer holds (week over week the brand is cited again): resolved.
    const later = await detect(18);
    expect(later.find((o) => o.type === "citation_loss")?.status).toBe("resolved");
    expect(later.find((o) => o.type === "visibility_decline")?.status).toBe("converted");
  });

  it("keeps dismissed opportunities dismissed and reopens expired snoozes", async () => {
    answer = losing;
    await monitorOn(0, 3);
    const found = await detect(1);
    const publisher = found.find((o) => o.type === "publisher")!;
    const prompt = found.find((o) => o.type === "high_intent_prompt")!;
    await decideOpportunity(member, brandId, publisher.id, { action: "dismiss" });
    await decideOpportunity(member, brandId, prompt.id, { action: "snooze", days: 2 });
    let again = await detect(2);
    expect(again.find((o) => o.id === publisher.id)?.status).toBe("dismissed");
    expect(again.find((o) => o.id === prompt.id)?.status).toBe("snoozed");
    again = await detect(5);
    expect(again.find((o) => o.id === prompt.id)?.status).toBe("open");
  });

  it("enforces permissions, membership and tenancy", async () => {
    answer = losing;
    await monitorOn(0, 3);
    const [first] = await detect(1);
    const viewerUser = await seedUser("Viewer");
    await seedMembership(org.organizationId, viewerUser.id, "viewer");
    const viewer = await resolveTenantById(viewerUser.id, org.organizationId);
    expect((await listOpportunities(viewer, brandId)).opportunities.length).toBeGreaterThan(0);
    await expect(convertOpportunity(viewer, brandId, first!.id)).rejects.toMatchObject({ code: "FORBIDDEN" });
    const project = await convertOpportunity(member, brandId, first!.id);
    await expect(convertOpportunity(member, brandId, first!.id)).rejects.toMatchObject({ code: "CONFLICT" });
    const outsider = await createTenant("Other Org");
    await expect(
      addTask(member, brandId, project.id, { title: "Ask them", assigneeId: outsider.userId }),
    ).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });
    await expect(getProject(outsider.ctx, brandId, project.id)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(listOpportunities(outsider.ctx, brandId)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});
