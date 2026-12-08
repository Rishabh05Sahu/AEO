/**
 * RLS coverage for the visibility tables: with one organization's data present, another
 * organization's transaction must see none of it, and must not be able to write into it.
 */
import { getDb, withTenant } from "@acknowleg/db";
import { getOwnerDb, resetDatabase, seedBrand } from "@acknowleg/db/testing";
import { beforeEach, describe, expect, it } from "vitest";
import { createTenant, type TenantFixture } from "../setup/fixtures";

let a: TenantFixture;
let b: TenantFixture;

beforeEach(async () => {
  await resetDatabase();
  a = await createTenant("Org A");
  b = await createTenant("Org B");
  const owner = getOwnerDb();
  const brand = await seedBrand(b.organizationId, "b-brand.com");
  const competitor = await owner.competitor.create({
    data: { organizationId: b.organizationId, brandId: brand.id, name: "Rival" },
  });
  const prompt = await owner.prompt.create({
    data: { organizationId: b.organizationId, brandId: brand.id, text: "secret prompt" },
  });
  const run = await owner.promptRun.create({
    data: {
      organizationId: b.organizationId,
      brandId: brand.id,
      promptId: prompt.id,
      engine: "fixture",
      status: "succeeded",
    },
  });
  const snapshot = await owner.answerSnapshot.create({
    data: {
      organizationId: b.organizationId,
      brandId: brand.id,
      promptRunId: run.id,
      engine: "fixture",
      model: "fixture",
      collectionMethod: "fixture",
      country: "US",
      answerText: "secret answer",
      rawStorageKey: "orgs/x/answers/y.json",
      collectedAt: new Date(),
    },
  });
  await owner.brandMention.create({
    data: {
      organizationId: b.organizationId,
      snapshotId: snapshot.id,
      competitorId: competitor.id,
      entityName: "Rival",
      position: 1,
      firstOffset: 0,
      occurrences: 1,
      matchedText: "Rival",
    },
  });
  await owner.citation.create({
    data: {
      organizationId: b.organizationId,
      snapshotId: snapshot.id,
      url: "https://x.com",
      domain: "x.com",
      inline: true,
      position: 1,
      owner: "other",
    },
  });
  await owner.usageEvent.create({ data: { organizationId: b.organizationId, meter: "answer_engine.call" } });
  await owner.entitlement.create({ data: { organizationId: b.organizationId, key: "prompts.active", limitValue: 99 } });
});

describe("visibility tables", () => {
  it("are invisible to another organization and without context", async () => {
    const counts = (tx: Parameters<Parameters<typeof withTenant>[1]>[0]) =>
      Promise.all([
        tx.competitor.count(),
        tx.prompt.count(),
        tx.promptRun.count(),
        tx.answerSnapshot.count(),
        tx.brandMention.count(),
        tx.citation.count(),
        tx.usageEvent.count(),
        tx.entitlement.count(),
      ]);
    expect(await withTenant(a.organizationId, counts)).toEqual([0, 0, 0, 0, 0, 0, 0, 0]);
    expect(await withTenant(b.organizationId, counts)).toEqual([1, 1, 1, 1, 1, 1, 1, 1]);
    expect(await getDb().answerSnapshot.count()).toBe(0);
  });

  it("cannot be written into another organization", async () => {
    const [brand] = await getOwnerDb().brand.findMany({ where: { organizationId: b.organizationId } });
    await expect(
      withTenant(a.organizationId, (tx) =>
        tx.prompt.create({ data: { organizationId: b.organizationId, brandId: brand!.id, text: "injected" } }),
      ),
    ).rejects.toThrow(/row-level security/i);
  });

  it("keeps usage append-only and entitlements read-only for the application", async () => {
    await expect(withTenant(b.organizationId, (tx) => tx.usageEvent.deleteMany())).rejects.toThrow(
      /permission denied/i,
    );
    await expect(
      withTenant(b.organizationId, (tx) => tx.entitlement.updateMany({ data: { limitValue: 100_000 } })),
    ).rejects.toThrow(/permission denied/i);
    await expect(
      withTenant(b.organizationId, (tx) =>
        tx.entitlement.create({
          data: { organizationId: b.organizationId, key: "competitors.per_brand", limitValue: 999 },
        }),
      ),
    ).rejects.toThrow(/permission denied/i);
  });
});
