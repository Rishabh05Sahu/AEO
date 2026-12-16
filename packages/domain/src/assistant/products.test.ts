import { describe, expect, it } from "vitest";
import { cartUrl, suggestProducts, type CatalogItem } from "./products";

const item = (over: Partial<CatalogItem>): CatalogItem => ({
  id: over.title ?? "x",
  title: "Thing",
  description: "",
  url: "https://shop.acme.com/products/thing",
  status: "active",
  priceMin: "20.00",
  priceMax: "20.00",
  currency: "USD",
  cartVariantId: "4455",
  available: true,
  ...over,
});

const catalog = [
  item({ title: "Linen Shirt", description: "Breathable summer shirt in white linen." }),
  item({ title: "Oxford Shirt", priceMax: "45.00", description: "Cotton shirt for the office.", available: false }),
  item({ title: "Running Shoes", description: "Light trail running shoe." }),
  item({ title: "Draft Hat", status: "draft" }),
  item({ title: "Hidden Shirt", url: null }),
  item({ title: "抹茶ラテ", description: "" }),
];

describe("suggestProducts (C2.5)", () => {
  it("ranks title matches over description matches, only for buyable published products", () => {
    const found = suggestProducts("Do you have a linen shirt for summer?", catalog);
    expect(found.map((p) => p.title)).toEqual(["Linen Shirt", "Oxford Shirt"]);
    expect(found[0]).toMatchObject({ price: "USD 20.00", cartUrl: "https://shop.acme.com/cart/4455:1" });
    // Out of stock: shown, but no cart link; a price range is kept as a range.
    expect(found[1]).toMatchObject({ price: "USD 20.00–45.00", cartUrl: null });
  });

  it("matches plurals, ignores filler words, and suggests nothing for unrelated questions", () => {
    expect(suggestProducts("shoe for running", catalog).map((p) => p.title)).toEqual(["Running Shoes"]);
    expect(suggestProducts("What is the best one for me?", catalog)).toEqual([]);
    expect(suggestProducts("hat", catalog)).toEqual([]);
  });

  it("finds titles inside questions written without spaces", () => {
    expect(suggestProducts("抹茶ラテはありますか", catalog).map((p) => p.title)).toEqual(["抹茶ラテ"]);
  });

  it("builds cart links only for https pages and numeric variant ids", () => {
    expect(cartUrl({ url: "http://shop.acme.com/p", cartVariantId: "1", available: true })).toBeNull();
    expect(cartUrl({ url: "https://shop.acme.com/p", cartVariantId: "gid://x", available: true })).toBeNull();
  });
});
