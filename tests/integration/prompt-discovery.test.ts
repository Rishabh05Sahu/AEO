import {
  AnswerEngineError,
  FixtureSuggester,
  setPromptSuggesterOverride,
  type PromptSuggester,
} from "@statwide/answer-engines";
import { withTenant } from "@statwide/db";
import { getOwnerDb, resetDatabase, seedMembership, seedUser } from "@statwide/db/testing";
import { createBrand } from "@statwide/domain/brands";
import { createCompetitor } from "@statwide/domain/competitors";
import { JOB_REGISTRATIONS } from "@statwide/domain/jobs";
import {
  acceptPromptSuggestion,
  createPrompt,
  dismissPromptSuggestion,
  getPromptDiscovery,
  listPrompts,
  requestPromptSuggestions,
} from "@statwide/domain/prompts";
import { executeDelivery } from "@statwide/jobs";
import { resolveTenantById } from "@statwide/tenancy";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createTenant, type TenantFixture } from "../setup/fixtures";
import { recordingQueue } from "../setup/recording-queue";

const registration = JOB_REGISTRATIONS.find((r) => r.definition.name === "prompts.discover")!;
const requests: string[][] = [];
const languages: (string | undefined)[] = [];
const suggester = new FixtureSuggester((request) => {
  requests.push(request.existingPrompts);
  languages.push(request.language);
  return [
    { text: "Best product analytics tools for startups?", intent: "category", rationale: "Early research." },
    { text: "Is Acme worth it for funnels?", intent: "problem", rationale: "Branded." },
    { text: "Rival vs Mixpanel for B2B SaaS", intent: "comparison", rationale: "Comparing competitors." },
    { text: "best analytics tools", intent: "category", rationale: "Already tracked." },
  ];
});

let org: TenantFixture;
let brandId: string;
let queue: ReturnType<typeof recordingQueue>;

async function discover() {
  queue.sent.length = 0;
  await requestPromptSuggestions(org.ctx, queue, brandId, { category: "product analytics", country: "us" });
  for (const envelope of queue.sent) await executeDelivery(registration, envelope, { retryCount: 0, retryLimit: 2 });
}

beforeEach(async () => {
  await resetDatabase();
  requests.length = 0;
  languages.length = 0;
  setPromptSuggesterOverride(suggester);
  org = await createTenant("Discovery Org");
  brandId = (await createBrand(org.ctx, { name: "Acme", domain: "acme.com" })).id;
  await createCompetitor(org.ctx, brandId, { name: "Rival", domain: "rival.io" });
  await createPrompt(org.ctx, brandId, { text: "Best analytics tools?" });
  queue = recordingQueue();
});

afterEach(() => {
  setPromptSuggesterOverride(undefined);
  vi.restoreAllMocks();
});

describe("prompt discovery", () => {
  it("stores new unbranded suggestions with provenance, meters the call and reports what was skipped", async () => {
    await discover();
    const discovery = await getPromptDiscovery(org.ctx, brandId);
    expect(discovery.pending.map((s) => s.text)).toEqual([
      "Best product analytics tools for startups?",
      "Rival vs Mixpanel for B2B SaaS",
    ]);
    expect(discovery.pending[0]).toMatchObject({
      engine: "fixture",
      model: "fixture",
      country: "US",
      intent: "category",
    });
    expect(discovery.latest).toMatchObject({
      status: "succeeded",
      output: { proposed: 4, added: 2, skipped: { duplicate: 1, branded: 1, invalid: 0 } },
    });
    expect(requests[0]).toEqual(["Best analytics tools?"]);
    expect(await getOwnerDb().usageEvent.count({ where: { meter: "answer_engine.call" } })).toBe(1);
  });

  it("never re-proposes reviewed suggestions", async () => {
    await discover();
    const [first, second] = (await getPromptDiscovery(org.ctx, brandId)).pending;
    await dismissPromptSuggestion(org.ctx, first!.id);
    await acceptPromptSuggestion(org.ctx, second!.id);

    await discover();
    expect(requests).toHaveLength(1); // a repeat click within a minute reuses the same run

    vi.spyOn(Date, "now").mockReturnValue(Date.now() + 61_000);
    await discover();
    expect((await getPromptDiscovery(org.ctx, brandId)).pending).toHaveLength(0);
    expect(requests[1]).toHaveLength(3);
  });

  it("accepting creates an active prompt once; dismissing records the decision", async () => {
    await discover();
    const [first, second] = (await getPromptDiscovery(org.ctx, brandId)).pending;
    const prompt = await acceptPromptSuggestion(org.ctx, first!.id);
    expect(prompt).toMatchObject({ text: first!.text, country: "US", isActive: true });
    await expect(acceptPromptSuggestion(org.ctx, first!.id)).rejects.toMatchObject({ code: "CONFLICT" });
    await dismissPromptSuggestion(org.ctx, second!.id);

    const rows = await getOwnerDb().promptSuggestion.findMany({ orderBy: { text: "asc" } });
    expect(rows.map((r) => [r.status, r.promptId !== null, r.decidedById])).toEqual([
      ["accepted", true, org.userId],
      ["dismissed", false, org.userId],
    ]);
    expect((await listPrompts(org.ctx, brandId)).map((p) => p.text)).toContain(first!.text);
  });

  it("respects the active-prompt limit when accepting", async () => {
    await discover();
    const [first] = (await getPromptDiscovery(org.ctx, brandId)).pending;
    await getOwnerDb().entitlement.create({
      data: { organizationId: org.organizationId, key: "prompts.active", limitValue: 1 },
    });
    await expect(acceptPromptSuggestion(org.ctx, first!.id)).rejects.toMatchObject({ code: "CONFLICT" });
    expect(await getOwnerDb().promptSuggestion.count({ where: { status: "pending" } })).toBe(2);
  });

  it("fails cleanly without retry on provider auth errors and when no model is configured", async () => {
    const failing: PromptSuggester = {
      ...suggester,
      engine: "fixture",
      label: "x",
      parse: suggester.parse.bind(suggester),
      suggest: () => Promise.reject(new AnswerEngineError("auth", "API key not valid")),
    };
    setPromptSuggesterOverride(failing);
    await discover();
    expect((await getPromptDiscovery(org.ctx, brandId)).latest).toMatchObject({
      status: "failed",
      errorMessage: "API key not valid",
    });

    setPromptSuggesterOverride(null);
    await expect(requestPromptSuggestions(org.ctx, queue, brandId, { category: "analytics" })).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });
  });

  it("lets viewers read but not request or review, and isolates other tenants", async () => {
    await discover();
    const viewerUser = await seedUser("Viewer");
    await seedMembership(org.organizationId, viewerUser.id, "viewer");
    const viewer = await resolveTenantById(viewerUser.id, org.organizationId);
    const [first] = (await getPromptDiscovery(viewer, brandId)).pending;
    await expect(requestPromptSuggestions(viewer, queue, brandId, { category: "x y z" })).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    await expect(dismissPromptSuggestion(viewer, first!.id)).rejects.toMatchObject({ code: "FORBIDDEN" });

    const other = await createTenant("Other Org");
    await expect(acceptPromptSuggestion(other.ctx, first!.id)).rejects.toMatchObject({ code: "NOT_FOUND" });
    const leaked = await withTenant(other.organizationId, (tx) => tx.promptSuggestion.findMany());
    expect(leaked).toHaveLength(0);
    const moved = await withTenant(other.organizationId, (tx) =>
      tx.promptSuggestion.updateMany({ where: { id: first!.id }, data: { status: "dismissed" } }),
    );
    expect(moved.count).toBe(0);
  });
});

describe("prompt languages (A7)", () => {
  it("tracks prompts per language, suggests in that language and keeps it on accept", async () => {
    const hindi = await createPrompt(org.ctx, brandId, {
      text: "सबसे अच्छा एनालिटिक्स टूल कौन सा है?",
      country: "in",
      language: "HI",
    });
    expect(hindi).toMatchObject({ country: "IN", language: "hi" });
    // Same text in another market is a separate prompt; unknown languages are refused.
    await expect(
      createPrompt(org.ctx, brandId, { text: "Best analytics tools?", language: "xx" }),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
    expect((await listPrompts(org.ctx, brandId)).find((p) => p.text === "Best analytics tools?")?.language).toBe("en");

    queue.sent.length = 0;
    await requestPromptSuggestions(org.ctx, queue, brandId, {
      category: "analytics",
      country: "IN",
      language: "pt-br",
    });
    for (const envelope of queue.sent) await executeDelivery(registration, envelope, { retryCount: 0, retryLimit: 2 });
    expect(languages).toEqual(["Portuguese (Brazil)"]);
    const [first] = (await getPromptDiscovery(org.ctx, brandId)).pending;
    expect(first).toMatchObject({ country: "IN", language: "pt-BR" });
    expect(await acceptPromptSuggestion(org.ctx, first!.id)).toMatchObject({ country: "IN", language: "pt-BR" });
  });
});
