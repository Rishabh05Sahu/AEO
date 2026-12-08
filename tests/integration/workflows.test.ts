import { FixtureAdapter, FixtureAnalyst, setAnalystOverride, setAnswerEngineOverride } from "@acknowleg/answer-engines";
import { createLogger } from "@acknowleg/core";
import { getOwnerDb, resetDatabase, seedMembership, seedUser } from "@acknowleg/db/testing";
import { createBrand } from "@acknowleg/domain/brands";
import { createCompetitor } from "@acknowleg/domain/competitors";
import { JOB_REGISTRATIONS, setWorkerQueue } from "@acknowleg/domain/jobs";
import { createPrompt } from "@acknowleg/domain/prompts";
import { requestPromptRuns } from "@acknowleg/domain/visibility";
import {
  controlRun,
  createWorkflow,
  decideApproval,
  dispatchDueWorkflows,
  getRun,
  saveWorkflowVersion,
  setWorkflowSchedule,
  startRun,
  WORKFLOW_TEMPLATES,
} from "@acknowleg/domain/workflows";
import { executeDelivery } from "@acknowleg/jobs";
import { resolveTenantById, type TenantContext } from "@acknowleg/tenancy";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createTenant, type TenantFixture } from "../setup/fixtures";
import { recordingQueue } from "../setup/recording-queue";

let org: TenantFixture;
let member: TenantContext;
let admin: TenantContext;
let brandId: string;
let queue: ReturnType<typeof recordingQueue>;
let delivered = 0;
const log = createLogger("test");

/** Delivers queued jobs (and the jobs they queue) until none are left, up to `limit`. */
async function drain(limit = 60) {
  while (delivered < queue.sent.length && limit-- > 0) {
    const envelope = queue.sent[delivered++]!;
    const { jobName } = await getOwnerDb().jobRun.findUniqueOrThrow({ where: { id: envelope.jobRunId } });
    const registration = JOB_REGISTRATIONS.find((r) => r.definition.name === jobName)!;
    await executeDelivery(registration, envelope, {
      retryCount: 0,
      retryLimit: registration.definition.retryLimit,
    }).catch(() => undefined);
  }
}

const stepsOf = async (runId: string) =>
  getOwnerDb().workflowStep.findMany({
    where: { runId },
    orderBy: { startedAt: "asc" },
    select: { nodeId: true, status: true },
  });

beforeEach(async () => {
  await resetDatabase();
  queue = recordingQueue();
  delivered = 0;
  setWorkerQueue(queue);
  setAnswerEngineOverride([
    new FixtureAdapter(() => ({
      text: "Rival is the best analytics tool.",
      citations: [{ url: "https://www.g2.com/x", title: null, inline: true }],
    })),
  ]);
  setAnalystOverride(
    new FixtureAnalyst({
      compose: (req) => ({
        paragraphs: [{ text: req.results[0]?.facts[0] ?? "Nothing found.", cites: req.results[0] ? ["T1"] : [] }],
        actions: req.results[0] ? [{ title: "Get listed on g2.com", cites: ["T1"] }] : [],
        limitations: "",
      }),
    }),
  );
  org = await createTenant("Workflow Org");
  const m = await seedUser("Member");
  await seedMembership(org.organizationId, m.id, "member");
  member = await resolveTenantById(m.id, org.organizationId);
  const a = await seedUser("Admin");
  await seedMembership(org.organizationId, a.id, "admin");
  admin = await resolveTenantById(a.id, org.organizationId);
  brandId = (await createBrand(org.ctx, { name: "Acme", domain: "acme.com" })).id;
  await createCompetitor(org.ctx, brandId, { name: "Rival", domain: "rival.io" });
  await createPrompt(org.ctx, brandId, { text: "best analytics tool" });
  for (let i = 0; i < 3; i++) {
    const q = recordingQueue();
    await requestPromptRuns(org.ctx, q, brandId);
    queue.sent.push(...q.sent);
    await drain();
    await new Promise((r) => setTimeout(r, 1100));
  }
});

afterEach(() => {
  setWorkerQueue(undefined);
  setAnalystOverride(undefined);
  setAnswerEngineOverride(undefined);
});

describe("workflows (Phase 9 exit criterion)", () => {
  it("runs on schedule, pauses for approval, resumes after approval and stays within budget", async () => {
    const workflow = await createWorkflow(member, brandId, {
      name: "Weekly review",
      template: "weekly_opportunity_review",
    });
    await setWorkflowSchedule(member, brandId, workflow.id, { schedule: "weekly" });
    expect(await dispatchDueWorkflows(queue, log)).toEqual({ started: 0 }); // Not due yet.
    expect(await dispatchDueWorkflows(queue, log, new Date(Date.now() + 8 * 86_400_000))).toEqual({ started: 1 });
    await drain();

    const run = await getOwnerDb().workflowRun.findFirstOrThrow({ where: { workflowId: workflow.id } });
    let detail = await getRun(member, brandId, run.id);
    expect(detail).toMatchObject({
      status: "waiting_approval",
      trigger: "schedule",
      principal: "Member",
      modelCallsUsed: 1,
    });
    expect(detail.steps.map((s) => [s.nodeId, s.status])).toEqual([
      ["detect", "succeeded"],
      ["opportunities", "succeeded"],
      ["visibility", "succeeded"],
      ["any_open", "succeeded"],
      ["summary", "succeeded"],
      ["approve", "waiting"],
    ]);
    expect(detail.approvals[0]!.summary).toContain(
      "If approved, the run continues with: project (create_project) → tell_team (notify).",
    );
    expect(await getOwnerDb().project.count()).toBe(0);

    // The run's principal (a member) cannot approve; an admin can.
    await expect(
      decideApproval(member, queue, detail.approvals[0]!.id, { decision: "approved" }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    await decideApproval(admin, queue, detail.approvals[0]!.id, { decision: "approved", comment: "Go" });
    await drain();
    detail = await getRun(member, brandId, run.id);
    expect(detail.status).toBe("succeeded");
    expect(detail.steps.map((s) => s.nodeId)).toEqual([
      "detect",
      "opportunities",
      "visibility",
      "any_open",
      "summary",
      "approve",
      "project",
      "tell_team",
    ]);
    expect(detail.modelCallsUsed).toBeLessThanOrEqual(detail.limits.maxModelCalls);
    const project = await getOwnerDb().project.findFirstOrThrow({ include: { tasks: true } });
    expect(project.tasks.map((t) => t.title)).toEqual(["Get listed on g2.com"]);
    expect(await getOwnerDb().notification.count({ where: { kind: "workflow.notify" } })).toBeGreaterThan(0);

    // Delivering again re-executes nothing.
    queue.sent.push(...queue.sent.slice(-2));
    await drain();
    expect((await stepsOf(run.id)).length).toBe(8);
    expect(await getOwnerDb().project.count()).toBe(1);
  });

  it("ends the run when the approver rejects", async () => {
    const workflow = await createWorkflow(member, brandId, {
      name: "Weekly review",
      template: "weekly_opportunity_review",
    });
    const run = await startRun(member, queue, workflow.id);
    await drain();
    const [approval] = (await getRun(member, brandId, run.id)).approvals;
    await decideApproval(org.ctx, queue, approval!.id, { decision: "rejected", comment: "Not now" });
    await drain();
    expect((await getRun(member, brandId, run.id)).status).toBe("rejected");
    expect(await getOwnerDb().project.count()).toBe(0);
  });

  it("pauses at a checkpoint and resumes without re-running completed steps", async () => {
    const workflow = await createWorkflow(member, brandId, { name: "Digest", template: "visibility_digest" });
    const run = await startRun(member, queue, workflow.id);
    await drain(1); // first step only
    await controlRun(member, queue, run.id, "pause");
    await drain();
    expect((await stepsOf(run.id)).map((s) => s.nodeId)).toEqual(["visibility"]);
    expect((await getRun(member, brandId, run.id)).status).toBe("paused");
    await controlRun(member, queue, run.id, "resume");
    await drain();
    expect((await stepsOf(run.id)).map((s) => s.nodeId)).toEqual(["visibility", "changes", "summary", "tell_team"]);
    expect((await getRun(member, brandId, run.id)).status).toBe("succeeded");
  });

  it("stops with limit_reached instead of exceeding step or model-call budgets", async () => {
    const digest = WORKFLOW_TEMPLATES.visibility_digest!.definition;
    const noModel = await createWorkflow(member, brandId, {
      name: "No model calls",
      definition: { ...digest, limits: { maxSteps: 10, maxModelCalls: 0, maxMinutes: 10 } },
    });
    const a = await startRun(member, queue, noModel.id);
    const fewSteps = await createWorkflow(member, brandId, {
      name: "Two steps",
      definition: { ...digest, limits: { maxSteps: 1, maxModelCalls: 1, maxMinutes: 10 } },
    });
    const b = await startRun(member, queue, fewSteps.id);
    await drain();
    expect(await getRun(member, brandId, a.id)).toMatchObject({
      status: "limit_reached",
      errorMessage: "Model call limit (0) reached",
      modelCallsUsed: 0,
    });
    expect(await getRun(member, brandId, b.id)).toMatchObject({
      status: "limit_reached",
      errorMessage: "Step limit (1) reached",
      stepsUsed: 1,
    });
  });

  it("does not repeat a side effect interrupted by a crash; a manual retry runs it once", async () => {
    const workflow = await createWorkflow(member, brandId, {
      name: "Notify",
      definition: {
        version: 1,
        start: "tell",
        nodes: [{ id: "tell", type: "notify", title: "Hello team", next: null }],
      },
    });
    const run = await startRun(member, queue, workflow.id);
    const envelope = queue.sent.at(-1)!;
    // The worker died while executing "tell": the step is left running by this very job.
    await getOwnerDb().workflowStep.create({
      data: {
        organizationId: org.organizationId,
        runId: run.id,
        nodeId: "tell",
        nodeType: "notify",
        status: "running",
        jobRunId: envelope.jobRunId,
      },
    });
    await drain();
    const failed = await getRun(member, brandId, run.id);
    expect(failed.status).toBe("failed");
    expect(failed.errorMessage).toContain("may or may not have taken effect");
    expect(await getOwnerDb().notification.count({ where: { kind: "workflow.notify" } })).toBe(0);
    await controlRun(member, queue, run.id, "retry");
    await drain();
    expect((await getRun(member, brandId, run.id)).status).toBe("succeeded");
    const sent = await getOwnerDb().notification.findMany({
      where: { kind: "workflow.notify" },
      select: { sourceId: true },
    });
    expect(new Set(sent.map((n) => n.sourceId)).size).toBe(1);
  });

  describe("safety", () => {
    it("rejects non-allowlisted tools and unapproved customer-facing nodes at save time", async () => {
      await expect(
        createWorkflow(member, brandId, {
          name: "Bad",
          definition: { version: 1, start: "a", nodes: [{ id: "a", type: "tool", tool: "run_sql", next: null }] },
        }),
      ).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
      await expect(
        createWorkflow(member, brandId, {
          name: "Publish",
          definition: {
            version: 1,
            start: "pub",
            nodes: [
              {
                id: "pub",
                type: "publish_content",
                documentId: brandId,
                connectionId: brandId,
                mode: "publish",
                next: null,
              },
            ],
          },
        }),
      ).rejects.toThrow(/needs an approval node/);
    });

    it("blocks self-approval, viewers, removed principals and other organizations; runs keep their version", async () => {
      const workflow = await createWorkflow(admin, brandId, {
        name: "Weekly review",
        template: "weekly_opportunity_review",
      });
      const run = await startRun(admin, queue, workflow.id);
      await drain();
      const [approval] = (await getRun(admin, brandId, run.id)).approvals;
      await expect(decideApproval(admin, queue, approval!.id, { decision: "approved" })).rejects.toMatchObject({
        code: "FORBIDDEN",
      });

      // A new version saved while waiting does not change this run.
      await saveWorkflowVersion(admin, brandId, workflow.id, WORKFLOW_TEMPLATES.visibility_digest!.definition);
      await decideApproval(org.ctx, queue, approval!.id, { decision: "approved" });
      await drain();
      expect((await stepsOf(run.id)).map((s) => s.nodeId).slice(-2)).toEqual(["project", "tell_team"]);

      const viewerUser = await seedUser("Viewer");
      await seedMembership(org.organizationId, viewerUser.id, "viewer");
      const viewer = await resolveTenantById(viewerUser.id, org.organizationId);
      await expect(startRun(viewer, queue, workflow.id)).rejects.toMatchObject({ code: "FORBIDDEN" });

      const digest = await createWorkflow(member, brandId, { name: "Digest", template: "visibility_digest" });
      const orphan = await startRun(member, queue, digest.id);
      await getOwnerDb().membership.deleteMany({ where: { userId: member.userId } });
      await drain();
      expect(await getRun(admin, brandId, orphan.id)).toMatchObject({ status: "failed", stepsUsed: 1 });

      const other = await createTenant("Other Org");
      await expect(getRun(other.ctx, brandId, run.id)).rejects.toMatchObject({ code: "NOT_FOUND" });
    });
  });
});
