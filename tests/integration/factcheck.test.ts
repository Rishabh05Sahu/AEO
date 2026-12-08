import {
  FixtureAdapter,
  FixtureClaimChecker,
  setAnswerEngineOverride,
  setClaimCheckerOverride,
} from "@acknowleg/answer-engines";
import { getOwnerDb, resetDatabase, seedMembership, seedUser } from "@acknowleg/db/testing";
import { createBrand } from "@acknowleg/domain/brands";
import { createCompetitor } from "@acknowleg/domain/competitors";
import { createClaim, deleteClaim, getFactCheck, requestClaimCheck, setIssueStatus } from "@acknowleg/domain/factcheck";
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
  for (const envelope of queue.sent)
    await executeDelivery(registrationFor(job), envelope, { retryCount: 0, retryLimit: 2 });
}

const monitor = () => deliver("visibility.run-prompt", (q) => requestPromptRuns(org.ctx, q, brandId));
const issues = async () => (await getFactCheck(org.ctx, brandId)).issues;

beforeEach(async () => {
  await resetDatabase();
  // Both prompts get an answer repeating the same wrong price for Acme; Rival's price is irrelevant.
  setAnswerEngineOverride([
    new FixtureAdapter(() => ({
      text: "Acme Pro costs $59 per month for small teams.\nRival Pro costs $49 per month for small teams.",
      citations: [],
    })),
  ]);
  setClaimCheckerOverride(new FixtureClaimChecker());
  org = await createTenant("FactCheck Org");
  brandId = (await createBrand(org.ctx, { name: "Acme", domain: "acme.com" })).id;
  await createCompetitor(org.ctx, brandId, { name: "Rival", domain: "rival.io" });
  await createPrompt(org.ctx, brandId, { text: "acme pricing" });
  await createPrompt(org.ctx, brandId, { text: "acme cost for small teams" });
});

afterEach(() => {
  setAnswerEngineOverride(undefined);
  setClaimCheckerOverride(undefined);
});

describe("FactCheck", () => {
  it("turns a wrong pricing claim repeated in answers into one prioritized issue with evidence and one alert", async () => {
    const claim = await createClaim(org.ctx, brandId, {
      type: "pricing",
      text: "Acme Pro costs $49 per month.",
      sourceUrl: "https://acme.com/pricing",
    });
    await monitor();
    const [issue, ...rest] = await issues();
    expect(rest).toEqual([]);
    expect(issue).toMatchObject({
      claimId: claim.id,
      excerpt: "Acme Pro costs $59 per month for small teams.",
      severity: "high",
      status: "open",
      occurrences: 2,
      claim: { type: "pricing", sourceUrl: "https://acme.com/pricing" },
    });
    const facts = await getFactCheck(org.ctx, brandId);
    expect(facts).toMatchObject({ checkedAnswers: 2, claims: [{ contradicted: 2, supported: 0 }] });
    expect(await getOwnerDb().notification.count({ where: { kind: "factcheck.issue_opened" } })).toBe(1);
    await expect(deleteClaim(org.ctx, brandId, claim.id)).rejects.toMatchObject({ code: "CONFLICT" });
  });

  it("reopens a resolved issue when the statement comes back, but keeps dismissed ones dismissed", async () => {
    await createClaim(org.ctx, brandId, { type: "pricing", text: "Acme Pro costs $49 per month." });
    await monitor();
    const [issue] = await issues();
    await setIssueStatus(org.ctx, brandId, issue!.id, { status: "resolved" });
    await monitor();
    expect((await issues())[0]).toMatchObject({ status: "open", occurrences: 4 });
    expect(await getOwnerDb().notification.count({ where: { kind: "factcheck.issue_opened" } })).toBe(2);

    await setIssueStatus(org.ctx, brandId, issue!.id, { status: "dismissed" });
    await monitor();
    expect((await issues())[0]).toMatchObject({ status: "dismissed", occurrences: 6 });
  });

  it("records agreement as support, and checks answers collected before the claim existed", async () => {
    await monitor();
    expect(await getOwnerDb().claimCheck.count()).toBe(0);
    await createClaim(org.ctx, brandId, { type: "pricing", text: "Acme Pro costs $59 per month." });
    await deliver("factcheck.check-answers", (q) => requestClaimCheck(org.ctx, q, brandId));
    const facts = await getFactCheck(org.ctx, brandId);
    expect(facts).toMatchObject({ checkedAnswers: 2, issues: [], claims: [{ supported: 2, contradicted: 0 }] });
  });

  it("enforces permissions, configuration and tenancy", async () => {
    await createClaim(org.ctx, brandId, { type: "pricing", text: "Acme Pro costs $49 per month." });
    await monitor();
    const [issue] = await issues();
    const viewerUser = await seedUser("Viewer");
    await seedMembership(org.organizationId, viewerUser.id, "viewer");
    const viewer = await resolveTenantById(viewerUser.id, org.organizationId);
    expect((await getFactCheck(viewer, brandId)).issues).toHaveLength(1);
    await expect(setIssueStatus(viewer, brandId, issue!.id, { status: "resolved" })).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    await expect(createClaim(org.ctx, brandId, { type: "pricing", text: "x" })).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });
    setClaimCheckerOverride(null);
    await expect(requestClaimCheck(org.ctx, recordingQueue(), brandId)).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });
    const other = await createTenant("Other Org");
    await expect(getFactCheck(other.ctx, brandId)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});
