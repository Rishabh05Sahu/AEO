import { getOwnerDb, resetDatabase, seedMembership, seedUser } from "@statwide/db/testing";
import { authenticateApiKey, createApiKey } from "@statwide/domain/api-keys";
import { createBrand } from "@statwide/domain/brands";
import { exportDataset } from "@statwide/domain/exports";
import { getChannelResults } from "@statwide/domain/results";
import { createTrackingSite, recordTrackingEvent } from "@statwide/domain/revenue";
import { resolveTenantById } from "@statwide/tenancy";
import { beforeEach, describe, expect, it } from "vitest";
import { createTenant, type TenantFixture } from "../setup/fixtures";

let org: TenantFixture;
let brandId: string;
const DAY = 86_400_000;
const today = new Date();
const yesterday = new Date(Date.now() - DAY);
const d = (x: Date) => x.toISOString().slice(0, 10);

async function seedSnapshot(at: Date, engine: string, mentioned: boolean) {
  const db = getOwnerDb();
  const prompt = await db.prompt.create({
    data: { organizationId: org.organizationId, brandId, text: `best tee ${Math.random()}` },
  });
  const run = await db.promptRun.create({
    data: { organizationId: org.organizationId, brandId, promptId: prompt.id, engine, status: "succeeded" },
  });
  const snapshot = await db.answerSnapshot.create({
    data: {
      organizationId: org.organizationId,
      brandId,
      promptRunId: run.id,
      engine,
      model: "fixture",
      collectionMethod: "fixture",
      country: "IN",
      answerText: "answer",
      rawStorageKey: "x",
      collectedAt: at,
    },
  });
  if (mentioned)
    await db.brandMention.create({
      data: {
        organizationId: org.organizationId,
        snapshotId: snapshot.id,
        entityName: "Snitch",
        position: 1,
        firstOffset: 0,
        occurrences: 1,
        matchedText: "Snitch",
      },
    });
}

beforeEach(async () => {
  await resetDatabase();
  org = await createTenant("Export Org");
  brandId = (await createBrand(org.ctx, { name: "Snitch", domain: "snitch.com" })).id;
});

describe("BI export (A14)", () => {
  it("exports daily results and visibility rows as formula-safe CSV", async () => {
    const key = (await createTrackingSite(org.ctx, brandId, { allowedHosts: "snitch.com" })).publicKey;
    for (const [anon, ref] of [
      ["visitor-aaaa1", "https://chatgpt.com/"],
      ["visitor-bbbb2", "https://chatgpt.com/"],
      ["visitor-cccc3", "https://www.google.com/"],
    ] as const)
      await recordTrackingEvent(
        { k: key, a: anon, t: "pageview", u: "https://snitch.com/tees", r: ref },
        { origin: "https://snitch.com" },
      );
    const db = getOwnerDb();
    const connection = await db.cmsConnection.create({
      data: {
        organizationId: org.organizationId,
        brandId,
        kind: "shopify",
        siteUrl: "https://s.myshopify.com",
        username: "s",
      },
    });
    for (const [i, currency, total] of [
      [1, "INR", 1_499_000_000n],
      [2, "USD", 20_000_000n],
    ] as const)
      await db.storeOrder.create({
        data: {
          organizationId: org.organizationId,
          brandId,
          connectionId: connection.id,
          externalId: `o${i}`,
          name: `#${i}`,
          orderedAt: today,
          currency,
          totalMicros: total,
          channel: "ai",
          aiEngine: "ChatGPT",
          rulesVersion: "channels-v2",
          syncedAt: today,
        },
      });

    const { csv } = await exportDataset(org.ctx, brandId, "results", 30);
    const lines = csv.trim().split("\r\n");
    expect(lines[0]).toBe("date,brand,channel,ai_engine,visits,leads,orders,revenue,currency");
    expect(lines).toContain(`${d(today)},Snitch,ai,ChatGPT,2,0,1,1499.00,INR`);
    expect(lines).toContain(`${d(today)},Snitch,ai,ChatGPT,0,0,1,20.00,USD`);
    expect(lines).toContain(`${d(today)},Snitch,search,,1,0,0,0.00,`);

    await seedSnapshot(yesterday, "openai", true);
    await seedSnapshot(yesterday, "openai", false);
    await seedSnapshot(today, "gemini", true);
    const visibility = (await exportDataset(org.ctx, brandId, "visibility", 30)).csv.trim().split("\r\n");
    expect(visibility).toEqual([
      "date,brand,engine,answers,brand_mentioned,mention_rate",
      `${d(yesterday)},Snitch,openai,2,1,0.5000`,
      `${d(today)},Snitch,gemini,1,1,1.0000`,
    ]);
  });

  it("is for members and above, and an export-only key reads exports and nothing else", async () => {
    const v = await seedUser("Viewer");
    await seedMembership(org.organizationId, v.id, "viewer");
    const viewer = await resolveTenantById(v.id, org.organizationId);
    await expect(exportDataset(viewer, brandId, "results", 30)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(exportDataset(org.ctx, brandId, "secrets", 30)).rejects.toMatchObject({ code: "NOT_FOUND" });

    const { key } = await createApiKey(org.ctx, { name: "Sheets", scopes: ["export:read"] });
    const tenant = await authenticateApiKey(key);
    expect((await exportDataset(tenant, brandId, "visibility", 7)).csv).toContain("date,brand,engine");
    await expect(getChannelResults(tenant, brandId)).rejects.toMatchObject({ code: "FORBIDDEN" });

    const other = await createTenant("Other Org");
    await expect(exportDataset(other.ctx, brandId, "results", 30)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});
