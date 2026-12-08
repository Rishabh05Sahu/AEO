import { describe, expect, it } from "vitest";
import { createOrganizationSchema, slugify } from "./organization.schema";

describe("slugify", () => {
  it("creates URL-safe slugs", () => {
    expect(slugify("Acme Analytics, Inc.")).toBe("acme-analytics-inc");
    expect(slugify("  Café  Growth  ")).toBe("cafe-growth");
  });

  it("caps the length without trailing hyphens", () => {
    const slug = slugify(`${"a".repeat(47)} b`);
    expect(slug.length).toBeLessThanOrEqual(48);
    expect(slug.endsWith("-")).toBe(false);
  });
});

describe("createOrganizationSchema", () => {
  it("rejects invalid slugs", () => {
    expect(createOrganizationSchema.safeParse({ name: "Acme", slug: "Bad Slug!" }).success).toBe(false);
  });
});
