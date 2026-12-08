import { validationFailed } from "@acknowleg/core";
import type { z } from "zod";

/** Validates untrusted input, converting Zod issues into a VALIDATION_FAILED AppError. */
export function parseInput<S extends z.ZodType>(schema: S, input: unknown): z.output<S> {
  const result = schema.safeParse(input);
  if (result.success) return result.data;
  const fieldErrors: Record<string, string> = {};
  for (const issue of result.error.issues) {
    const key = issue.path.join(".") || "_";
    fieldErrors[key] ??= issue.message;
  }
  throw validationFailed("Some fields are invalid", { fieldErrors });
}
