import { describe, expect, it } from "vitest";
import { nextDelivery } from "./schedule";

describe("nextDelivery (A16)", () => {
  it("weekly: the next Monday 06:00 UTC, strictly after the given time", () => {
    // 2026-12-11 is a Friday.
    expect(nextDelivery(new Date("2026-12-11T10:00:00Z"), "weekly").toISOString()).toBe("2026-12-14T06:00:00.000Z");
    expect(nextDelivery(new Date("2026-12-14T05:59:00Z"), "weekly").toISOString()).toBe("2026-12-14T06:00:00.000Z");
    expect(nextDelivery(new Date("2026-12-14T06:00:00Z"), "weekly").toISOString()).toBe("2026-12-21T06:00:00.000Z");
  });

  it("monthly: the 1st at 06:00 UTC, across year ends", () => {
    expect(nextDelivery(new Date("2026-12-11T10:00:00Z"), "monthly").toISOString()).toBe("2027-01-01T06:00:00.000Z");
    expect(nextDelivery(new Date("2027-01-01T05:00:00Z"), "monthly").toISOString()).toBe("2027-01-01T06:00:00.000Z");
    expect(nextDelivery(new Date("2027-01-31T23:00:00Z"), "monthly").toISOString()).toBe("2027-02-01T06:00:00.000Z");
  });
});
