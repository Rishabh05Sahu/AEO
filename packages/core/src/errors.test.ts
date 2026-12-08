import { describe, expect, it } from "vitest";
import { AppError, isAppError, notFound, validationFailed } from "./errors";

describe("AppError", () => {
  it("maps codes to HTTP statuses", () => {
    expect(notFound("Brand").httpStatus).toBe(404);
    expect(validationFailed("bad").httpStatus).toBe(422);
  });

  it("carries details and is detectable", () => {
    const error = validationFailed("Invalid input", { field: "name" });
    expect(isAppError(error)).toBe(true);
    expect(error.details).toEqual({ field: "name" });
    expect(isAppError(new Error("x"))).toBe(false);
  });

  it("keeps a stable message for not found", () => {
    expect(new AppError("NOT_FOUND", "Brand not found").message).toBe("Brand not found");
  });
});
