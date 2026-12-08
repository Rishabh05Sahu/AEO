import { FixtureAdapter, setAnswerEngineOverride } from "@acknowleg/answer-engines";
import { getOwnerDb, resetDatabase, seedMembership, seedUser } from "@acknowleg/db/testing";
import { createBrand } from "@acknowleg/domain/brands";
import { JOB_REGISTRATIONS } from "@acknowleg/domain/jobs";
import { createPrompt } from "@acknowleg/domain/prompts";
import { createShoppingPrompts, getShopping, requestRescan } from "@acknowleg/domain/shopping";
import { requestPromptRuns } from "@acknowleg/domain/visibility";
import { executeDelivery } from "@acknowleg/jobs";
import { resolveTenantById, type TenantContext } from "@acknowleg/tenancy";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createTenant, type TenantFixture } from "../setup/fixtures";
import { recordingQueue } from "../setup/recording-queue";

let org: TenantFixture;
let viewer: TenantContext;
let brandId: string;
const ids: Record<string, string> = {};

const registrationFor = (name: string) => JOB_REGISTRATIONS.find((r) => r.definition.name === name)!;
async function deliver(send: (queue: ReturnType<typeof recordingQueue>) => Promise<unknown>) {
  const queue = recordingQueue();
  await send(queue);
  for (const envelope of queue.sent) {
    const { jobName } = await getOwnerDb().jobRun.findUniqueOrThrow({ where: { id: envelope.jobRunId } });
    await executeDelivery(registrationFor(jobName), envelope, { retryCount: 0, retryLimit: 0 });
  }
}

/** What a search-grounded engine might answer for a buyer question about the store. */
const ANSWER = {
  text: [
    "The Collection Snowboard: Hydrogen is a popular all-mountain board at $600 from Acme Boards.",
    "Some retailers list the Collection Snowboard Liquid for $699, though Acme's own store may differ.",
    "Acme Boards also sells a Gift Card.",
  ].join(" "),
  citations: [
    { url: "https://shop.acme.com/products/the-collection-snowboard-hydrogen", title: "Hydrogen", inline: true },
  ],
};

async function seedCatalog(organizationId: string, brand: string, host = "shop.acme.com") {
  const db = getOwnerDb();
  const connection = await db.cmsConnection.create({
    data: {
      organizationId,
      brandId: brand,
      kind: "shopify",
      siteUrl: "https://acme.myshopify.com",
      username: "Acme Boards",
      status: "ok",
    },
  });
  const product = (externalId: string, title: string, handle: string, price: number | null, extra: object = {}) =>
    db.catalogProduct.create({
      data: {
        organizationId,
        brandId: brand,
        connectionId: connection.id,
        externalId,
        title,
        handle,
        url: `https://${host}/products/${handle}`,
        status: "active",
        priceMin: price,
        priceMax: price,
        currency: "USD",
        description: "A well-described product. ".repeat(8),
        syncedAt: new Date(),
        ...extra,
      },
    });
  ids.hydrogen = (
    await product("1", "The Collection Snowboard: Hydrogen", "the-collection-snowboard-hydrogen", 600)
  ).id;
  ids.liquid = (await product("2", "The Collection Snowboard: Liquid", "the-collection-snowboard-liquid", 749.95)).id;
  ids.gift = (await product("3", "Gift Card", "gift-card", 10, { description: "Gift card." })).id;
  ids.hidden = (await product("4", "The Hidden Snowboard Deluxe", "hidden", null, { url: null, description: "" })).id;
  ids.draft = (await product("5", "The Draft Snowboard", "draft", 500, { status: "draft" })).id;
}

beforeEach(async () => {
  await resetDatabase();
  setAnswerEngineOverride([new FixtureAdapter(() => ANSWER)]);
  org = await createTenant("Shopping Org");
  const v = await seedUser("Viewer");
  await seedMembership(org.organizationId, v.id, "viewer");
  viewer = await resolveTenantById(v.id, org.organizationId);
  brandId = (await createBrand(org.ctx, { name: "Acme Boards", domain: "acme.com" })).id;
  await seedCatalog(org.organizationId, brandId);
});
afterEach(() => setAnswerEngineOverride(undefined));

describe("shopping visibility (Phase 13)", () => {
  it("finds catalog products in collected answers with placement, links and price accuracy", async () => {
    await createPrompt(org.ctx, brandId, { text: "Best all-mountain snowboards under $800" });
    await deliver((q) => requestPromptRuns(org.ctx, q, brandId));

    const shopping = await getShopping(viewer, brandId);
    const row = (id: string) => shopping.products.find((p) => p.id === id)!;
    expect(row(ids.hydrogen!)).toMatchObject({
      answers: 1,
      cited: 1,
      bestPosition: 1,
      priceChecked: 1,
      mismatches: 0,
      engines: ["fixture"],
    });
    expect(row(ids.liquid!)).toMatchObject({ answers: 1, cited: 0, bestPosition: 2, priceChecked: 1, mismatches: 1 });
    // "Gift Card" is two words: counted because the answer names the brand.
    expect(row(ids.gift!)).toMatchObject({ answers: 1, priceChecked: 0 });
    expect(shopping.summary).toMatchObject({
      active: 4,
      answers: 1,
      answersWithProducts: 1,
      mentionedProducts: 3,
      priceChecks: 2,
      priceMismatches: 1,
    });
    expect(shopping.priceIssues).toEqual([
      expect.objectContaining({
        product: "The Collection Snowboard: Liquid",
        stated: "USD 699.00",
        catalog: "USD 749.95",
        engine: "fixture",
      }),
    ]);

    // Listing health: the price mismatch, the unpublished/unpriced/undescribed product, the short title.
    expect(row(ids.liquid!).issues.map((i) => i.code)).toEqual(["price_mismatch"]);
    expect(row(ids.hidden!).issues.map((i) => i.code)).toEqual(["not_published", "no_price", "no_description"]);
    expect(row(ids.gift!).issues.map((i) => i.code)).toEqual(["thin_description", "generic_title"]);
    expect(row(ids.draft!).issues).toEqual([]);
  });

  it("keeps answers that only echo a named product apart from real appearances", async () => {
    setAnswerEngineOverride([
      new FixtureAdapter((input) => ({
        text: `I cannot confirm if the ${input.prompt.includes("Hydrogen") ? "Collection Snowboard: Hydrogen" : "x"} by Acme Boards is available or what it costs.`,
        citations: [],
      })),
    ]);
    await createShoppingPrompts(org.ctx, brandId, { productIds: [ids.hydrogen], templates: ["buy"] });
    await deliver((q) => requestPromptRuns(org.ctx, q, brandId));

    const shopping = await getShopping(org.ctx, brandId);
    expect(shopping.summary).toMatchObject({
      answers: 1,
      mentionedProducts: 0,
      answersWithProducts: 0,
      askedAbout: 1,
      notRecognized: 1,
    });
    expect(shopping.products.find((p) => p.id === ids.hydrogen)).toMatchObject({
      answers: 0,
      askedAbout: 1,
      recognizedWhenAsked: 0,
    });
  });

  it("rescans stored answers after the catalog changes", async () => {
    await createPrompt(org.ctx, brandId, { text: "Best all-mountain snowboards under $800" });
    await getOwnerDb().catalogProduct.update({ where: { id: ids.liquid! }, data: { status: "archived" } });
    await deliver((q) => requestPromptRuns(org.ctx, q, brandId));
    expect((await getShopping(org.ctx, brandId)).summary.priceMismatches).toBe(0);

    await getOwnerDb().catalogProduct.update({ where: { id: ids.liquid! }, data: { status: "active" } });
    await expect(requestRescan(viewer, recordingQueue(), brandId)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await deliver((q) => requestRescan(org.ctx, q, brandId));
    expect((await getShopping(org.ctx, brandId)).summary.priceMismatches).toBe(1);
  });

  it("creates shopping prompts from products once, and keeps tenants apart", async () => {
    const input = { productIds: [ids.hydrogen, ids.draft], templates: ["buy", "alternatives"] };
    expect(await createShoppingPrompts(org.ctx, brandId, input)).toEqual({ created: 2, skipped: 0 });
    expect(await createShoppingPrompts(org.ctx, brandId, input)).toEqual({ created: 0, skipped: 2 });
    const prompts = (await getOwnerDb().prompt.findMany({ orderBy: { text: "asc" } })).map((p) => p.text);
    expect(prompts).toEqual([
      "What are the best alternatives to the Collection Snowboard: Hydrogen?",
      "Where can I buy the Collection Snowboard: Hydrogen from Acme Boards, and how much does it cost?",
    ]);
    await expect(createShoppingPrompts(viewer, brandId, input)).rejects.toMatchObject({ code: "FORBIDDEN" });

    const other = await createTenant("Other Org");
    await expect(getShopping(other.ctx, brandId)).rejects.toMatchObject({ code: "NOT_FOUND" });
    const otherBrand = (await createBrand(other.ctx, { name: "Beta", domain: "beta.io" })).id;
    expect((await getShopping(other.ctx, otherBrand)).products).toEqual([]);
  });
});
