import { describe, expect, it } from "vitest";
import { safeRedirectPath } from "./safe-redirect";

describe("safeRedirectPath", () => {
  it("keeps same-site relative paths", () => {
    expect(safeRedirectPath("/invite/abc")).toBe("/invite/abc");
  });

  it.each(["//evil.com", "https://evil.com", String.raw`/\evil.com`, "evil", "", undefined, 42])(
    "rejects %j",
    (value) => {
      expect(safeRedirectPath(value)).toBe("/");
    },
  );
});
