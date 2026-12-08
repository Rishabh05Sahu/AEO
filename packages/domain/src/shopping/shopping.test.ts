import { describe, expect, it } from "vitest";
import { productHealth } from "./health";
import { matchProducts, type MatchableProduct } from "./match";
import { judgePrice, pricesIn } from "./price";

const product = (
  over: Partial<MatchableProduct> & { id: string; title: string; handle: string },
): MatchableProduct => ({
  url: `https://shop.acme.com/products/${over.handle}`,
  priceMin: 600,
  priceMax: 600,
  currency: "USD",
  ...over,
});

const catalog = [
  product({
    id: "liquid",
    title: "The Collection Snowboard: Liquid",
    handle: "the-collection-snowboard-liquid",
    priceMin: 749.95,
    priceMax: 749.95,
  }),
  product({
    id: "hydrogen",
    title: "The Collection Snowboard: Hydrogen",
    handle: "the-collection-snowboard-hydrogen",
    priceMin: 600,
    priceMax: 600,
  }),
  product({
    id: "wax",
    title: "Selling Plans Ski Wax",
    handle: "selling-plans-ski-wax",
    priceMin: 9.95,
    priceMax: 49.95,
  }),
  product({ id: "gift", title: "Gift Card", handle: "gift-card", priceMin: 10, priceMax: 100 }),
  product({ id: "board", title: "Snowboard", handle: "snowboard" }),
];

describe("product matching (products-v1)", () => {
  it("finds products by title with placement and the price stated next to them", () => {
    const answer = [
      "For powder days, the **Collection Snowboard – Hydrogen** is a strong pick at about $600.",
      "Another option is the collection snowboard liquid, which sells for $699.",
      "Don't forget wax: Selling Plans Ski Wax costs between $9.95 and $49.95.",
      "A gift card makes a good present.",
    ].join("\n");
    const found = matchProducts(answer, [], catalog);
    expect(found.map((m) => [m.productId, m.position, m.method, m.priceStatus])).toEqual([
      ["hydrogen", 1, "title", "match"],
      ["liquid", 2, "title", "mismatch"],
      ["wax", 3, "title", "match"],
    ]);
    expect(found[1]!.statedPrice).toEqual({ amount: "699", currency: "USD" });
    expect(found[1]!.excerpt).toContain("sells for $699");
  });

  it("does not match one-word or very short titles by text, but does by the product URL", () => {
    expect(matchProducts("Buy a snowboard and a gift card.", [], catalog)).toEqual([]);
    // A two-word title counts once the answer names the brand.
    expect(matchProducts("Acme sells a Gift Card from $10.", [], catalog, ["Acme"])).toMatchObject([
      { productId: "gift", method: "title", priceStatus: "match" },
    ]);
    const found = matchProducts(
      "See the board here.",
      ["https://www.shop.acme.com/products/snowboard?variant=1"],
      catalog,
    );
    expect(found).toMatchObject([{ productId: "board", method: "url", cited: true, priceStatus: "not_stated" }]);
    // Same path on another store is not this product.
    expect(matchProducts("x", ["https://other.example/products/snowboard"], catalog)).toEqual([]);
  });

  it("marks title matches that also cite the product page", () => {
    const found = matchProducts(
      "The Collection Snowboard: Liquid is $749.95 (https://shop.acme.com/products/the-collection-snowboard-liquid).",
      [],
      catalog,
    );
    expect(found[0]).toMatchObject({ productId: "liquid", method: "title_and_url", cited: true, priceStatus: "match" });
  });
});

describe("context (products-v2)", () => {
  it("does not count echoes of the question or 'cannot find' answers as appearances (live Gemini, 2026-12-04)", () => {
    const prompt = "Where can I buy the Collection Snowboard: Hydrogen from Snitch, and how much does it cost?";
    const echoed = matchProducts(
      'I do not have access to real-time inventory or current pricing for specific fashion brands, so I cannot confirm if the "Collection Snowboard: Hydrogen" by Snitch is currently available for purchase or how much it costs.',
      [],
      catalog,
      ["Snitch"],
      prompt,
    );
    expect(echoed).toMatchObject([{ productId: "hydrogen", prompted: true, unrecognized: true }]);

    const known = matchProducts(
      "The Collection Snowboard: Hydrogen costs $600 on the Acme store.",
      [],
      catalog,
      [],
      prompt,
    );
    expect(known).toMatchObject([{ productId: "hydrogen", prompted: true, unrecognized: false, priceStatus: "match" }]);

    const organic = matchProducts(
      "Top pick: the Collection Snowboard: Liquid.",
      [],
      catalog,
      [],
      "Best snowboards for powder?",
    );
    expect(organic).toMatchObject([{ productId: "liquid", prompted: false, unrecognized: false }]);
  });

  it("reads a disclaimer in another sentence when the question named the product (live Gemini, 2026-12-04)", () => {
    const liquid = matchProducts(
      "I do not have access to real-time inventory, pricing, or specific product availability for Snitch. I recommend visiting the official Snitch website or checking their current catalog directly to see if the Collection Snowboard: Liquid is available for purchase and what its current price is.",
      [],
      catalog,
      ["Snitch"],
      "Where can I buy the Collection Snowboard: Liquid from Snitch, and how much does it cost?",
    );
    expect(liquid).toMatchObject([{ productId: "liquid", prompted: true, unrecognized: true }]);
    // Unprompted, a disclaimer elsewhere in the answer does not cancel a recommendation.
    const organic = matchProducts(
      "I can't check live stock. For powder, the Collection Snowboard: Liquid is a favourite.",
      [],
      catalog,
      [],
      "Best powder snowboards?",
    );
    expect(organic).toMatchObject([{ productId: "liquid", prompted: false, unrecognized: false }]);
  });

  it("trusts a cited product page even when the wording is hedged", () => {
    const found = matchProducts(
      "I can't confirm stock for the Collection Snowboard: Liquid, but it is listed here.",
      ["https://shop.acme.com/products/the-collection-snowboard-liquid"],
      catalog,
    );
    expect(found).toMatchObject([{ productId: "liquid", unrecognized: false, cited: true }]);
  });
});

describe("prices", () => {
  it("reads symbols and codes and maps $ to the catalog's dollar currency", () => {
    expect(pricesIn("from $1,299.00 or €999 or INR 4500", "USD")).toEqual([
      { amount: "1299.00", currency: "USD" },
      { amount: "999", currency: "EUR" },
      { amount: "4500", currency: "INR" },
    ]);
    expect(pricesIn("only $45", "CAD")).toEqual([{ amount: "45", currency: "CAD" }]);
  });

  it("judges against the variant range with a small tolerance", () => {
    const range = { priceMin: 10, priceMax: 50, currency: "USD" };
    expect(judgePrice([{ amount: "50.40", currency: "USD" }], range).status).toBe("match");
    expect(judgePrice([{ amount: "55", currency: "USD" }], range).status).toBe("mismatch");
    expect(judgePrice([{ amount: "40", currency: "EUR" }], range).status).toBe("unverifiable");
    expect(judgePrice([], range).status).toBe("not_stated");
    expect(
      judgePrice([{ amount: "5", currency: "USD" }], { priceMin: null, priceMax: null, currency: null }).status,
    ).toBe("unverifiable");
  });
});

describe("listing health (catalog-health-v1)", () => {
  const base = {
    title: "Trail Runner 2",
    status: "active",
    url: "https://x.com/p",
    description: "x".repeat(200),
    priceMin: 10,
    priceMismatches: 0,
  };

  it("flags what keeps assistants from quoting or linking a product", () => {
    expect(productHealth(base)).toEqual([]);
    const codes = productHealth({
      ...base,
      title: "Runner",
      url: null,
      description: "Fast.",
      priceMin: null,
      priceMismatches: 2,
    }).map((i) => i.code);
    expect(codes).toEqual(["price_mismatch", "not_published", "no_price", "thin_description", "generic_title"]);
    expect(productHealth({ ...base, description: "" }).map((i) => i.code)).toEqual(["no_description"]);
  });

  it("ignores products that are not for sale", () => {
    expect(productHealth({ ...base, status: "draft", url: null })).toEqual([]);
  });
});
