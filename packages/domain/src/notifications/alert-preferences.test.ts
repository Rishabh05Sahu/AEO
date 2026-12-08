import { describe, expect, it } from "vitest";
import { shouldNotify } from "./alert-preferences";

describe("shouldNotify", () => {
  it("notifies when the member has no saved preferences", () => {
    expect(shouldNotify(undefined, "visibility.brand_lost", "b1")).toBe(true);
  });

  it("respects disabled kinds and muted brands", () => {
    const preferences = { disabledKinds: ["visibility.brand_gained"], mutedBrandIds: ["b2"] };
    expect(shouldNotify(preferences, "visibility.brand_gained", "b1")).toBe(false);
    expect(shouldNotify(preferences, "visibility.brand_lost", "b2")).toBe(false);
    expect(shouldNotify(preferences, "visibility.brand_lost", "b1")).toBe(true);
    expect(shouldNotify(preferences, "visibility.brand_lost", null)).toBe(true);
  });
});
