import { getOwnerDb, resetDatabase, seedBrand } from "@acknowleg/db/testing";
import { createCompetitor, deleteCompetitor, listCompetitors, updateCompetitor } from "@acknowleg/domain/competitors";
import { createPrompt, listPrompts, updatePrompt } from "@acknowleg/domain/prompts";
import { beforeEach, describe, expect, it } from "vitest";
import { createTenant, type TenantFixture } from "../setup/fixtures";

let a: TenantFixture;
let b: TenantFixture;
let brandA: { id: string };
let brandB: { id: string };

beforeEach(async () => {
  await resetDatabase();
  a = await createTenant("Alpha");
  b = await createTenant("Beta");
  brandA = await seedBrand(a.organizationId, "acme.com");
  brandB = await seedBrand(b.organizationId, "beta.com");
});

describe("competitors", () => {
  it("creates competitors with normalized domains and aliases", async () => {
    const competitor = await createCompetitor(a.ctx, brandA.id, {
      name: "Rival",
      domain: "https://www.Rival.io/",
      aliases: "Rival Insights, , Rival Inc",
    });
    expect(competitor).toMatchObject({ domain: "rival.io", aliases: ["Rival Insights", "Rival Inc"] });
    const updated = await updateCompetitor(a.ctx, competitor.id, { domain: "" });
    expect(updated.domain).toBeNull();
    expect(await listCompetitors(a.ctx, brandA.id)).toHaveLength(1);
  });

  it("rejects duplicates and enforces the per-brand limit", async () => {
    await createCompetitor(a.ctx, brandA.id, { name: "Rival" });
    await expect(createCompetitor(a.ctx, brandA.id, { name: "Rival" })).rejects.toMatchObject({ code: "CONFLICT" });
    await getOwnerDb().entitlement.create({
      data: { organizationId: a.organizationId, key: "competitors.per_brand", limitValue: 1 },
    });
    await expect(createCompetitor(a.ctx, brandA.id, { name: "Other" })).rejects.toMatchObject({ code: "CONFLICT" });
  });

  it("isolates competitors across organizations and enforces permissions", async () => {
    const foreign = await createCompetitor(b.ctx, brandB.id, { name: "Hidden" });
    await expect(createCompetitor(a.ctx, brandB.id, { name: "X" })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(deleteCompetitor(a.ctx, foreign.id)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(createCompetitor({ ...a.ctx, role: "viewer" }, brandA.id, { name: "X" })).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
  });
});

describe("prompts", () => {
  it("creates prompts with a default country and rejects duplicates", async () => {
    const prompt = await createPrompt(a.ctx, brandA.id, { text: "best analytics tools for startups" });
    expect(prompt).toMatchObject({ country: "US", isActive: true });
    await expect(createPrompt(a.ctx, brandA.id, { text: "best analytics tools for startups" })).rejects.toMatchObject({
      code: "CONFLICT",
    });
    await expect(
      createPrompt(a.ctx, brandA.id, { text: "best analytics tools for startups", country: "gb" }),
    ).resolves.toMatchObject({ country: "GB" });
  });

  it("limits active prompts per organization, counting re-activation", async () => {
    await getOwnerDb().entitlement.create({
      data: { organizationId: a.organizationId, key: "prompts.active", limitValue: 1 },
    });
    const first = await createPrompt(a.ctx, brandA.id, { text: "first prompt here" });
    await expect(createPrompt(a.ctx, brandA.id, { text: "second prompt here" })).rejects.toMatchObject({
      code: "CONFLICT",
    });
    await updatePrompt(a.ctx, first.id, { isActive: false });
    const second = await createPrompt(a.ctx, brandA.id, { text: "second prompt here" });
    expect(second.isActive).toBe(true);
    await expect(updatePrompt(a.ctx, first.id, { isActive: true })).rejects.toMatchObject({ code: "CONFLICT" });
  });

  it("hides other organizations' prompts and blocks viewers", async () => {
    await createPrompt(b.ctx, brandB.id, { text: "beta private prompt" });
    await expect(listPrompts(a.ctx, brandB.id)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(
      createPrompt({ ...a.ctx, role: "viewer" }, brandA.id, { text: "viewer prompt" }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});
