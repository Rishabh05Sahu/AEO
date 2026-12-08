import { FixtureAdapter, setAnswerEngineOverride } from "@statwide/answer-engines";
import { resetDatabase, seedMembership, seedUser } from "@statwide/db/testing";
import { createBrand } from "@statwide/domain/brands";
import { createCompetitor } from "@statwide/domain/competitors";
import { JOB_REGISTRATIONS } from "@statwide/domain/jobs";
import { createPrompt } from "@statwide/domain/prompts";
import { requestPromptRuns } from "@statwide/domain/visibility";
import { getContentGaps, requestPageInventory, setWebsiteFetcherOverride } from "@statwide/domain/website";
import { executeDelivery } from "@statwide/jobs";
import { resolveTenantById } from "@statwide/tenancy";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createTenant, type TenantFixture } from "../setup/fixtures";
import { recordingQueue } from "../setup/recording-queue";

const encode = (text: string) => new TextEncoder().encode(text);
const registrationFor = (name: string) => JOB_REGISTRATIONS.find((r) => r.definition.name === name)!;
const sitemap = `<urlset>${["/", "/pricing", "/compare/acme-vs-rival", "/blog/funnel-analysis-guide"]
  .map((path) => `<url><loc>https://acme.com${path}</loc></url>`)
  .join("")}</urlset>`;

let org: TenantFixture;
let brandId: string;

async function deliver(send: (queue: ReturnType<typeof recordingQueue>) => Promise<unknown>, job: string) {
  const queue = recordingQueue();
  await send(queue);
  for (const envelope of queue.sent) {
    await executeDelivery(registrationFor(job), envelope, { retryCount: 0, retryLimit: 1 });
  }
}

beforeEach(async () => {
  await resetDatabase();
  setWebsiteFetcherOverride(async (url) =>
    url === "https://acme.com/sitemap.xml"
      ? { status: 200, finalUrl: url, body: encode(sitemap) }
      : { status: 404, finalUrl: url, body: encode("") },
  );
  // Answers always recommend Stellar and never mention Acme.
  setAnswerEngineOverride([new FixtureAdapter(() => ({ text: "Stellar is the usual pick.", citations: [] }))]);
  org = await createTenant("Gaps Org");
  brandId = (await createBrand(org.ctx, { name: "Acme", domain: "acme.com" })).id;
  await createCompetitor(org.ctx, brandId, { name: "Rival", domain: "rival.io" });
  await createCompetitor(org.ctx, brandId, { name: "Stellar", domain: "stellar.dev" });
  await createPrompt(org.ctx, brandId, { text: "Best funnel analysis tools for startups" });
  await createPrompt(org.ctx, brandId, { text: "How to measure retention cohorts" });
});

afterEach(() => {
  setWebsiteFetcherOverride(undefined);
  setAnswerEngineOverride(undefined);
});

describe("content gaps", () => {
  it("needs a page inventory first", async () => {
    expect(await getContentGaps(org.ctx, brandId)).toMatchObject({ hasInventory: false, gaps: [] });
  });

  it("combines the inventory with measured visibility", async () => {
    await deliver((q) => requestPageInventory(org.ctx, q, brandId), "website.page-inventory");
    await deliver((q) => requestPromptRuns(org.ctx, q, brandId), "visibility.run-prompt");

    const report = await getContentGaps(org.ctx, brandId);
    expect(report).toMatchObject({ hasInventory: true, answers: 2 });
    expect(report.gaps.map((g) => [g.key.split(":")[0], g.title, g.priority])).toEqual([
      ["competitor", "No comparison page for Stellar", "high"],
      ["prompt", 'No page targets "How to measure retention cohorts"', "high"],
      ["type", "No customer stories", "low"],
      ["type", "No integration pages", "low"],
    ]);
    expect(report.gaps[0]?.reason).toContain("Stellar was mentioned in 100% vs your 0%");
  });

  it("is readable by viewers and invisible to other tenants", async () => {
    await deliver((q) => requestPageInventory(org.ctx, q, brandId), "website.page-inventory");
    const viewerUser = await seedUser("Viewer");
    await seedMembership(org.organizationId, viewerUser.id, "viewer");
    const viewer = await resolveTenantById(viewerUser.id, org.organizationId);
    expect((await getContentGaps(viewer, brandId)).hasInventory).toBe(true);

    const other = await createTenant("Other Org");
    await expect(getContentGaps(other.ctx, brandId)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});
