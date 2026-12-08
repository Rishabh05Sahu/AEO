import { z } from "zod";

const MAX_ALIASES = 10;
const MAX_ALIAS_LENGTH = 80;

/**
 * Alternative names used for mention detection. Accepts an array or a comma-separated string
 * (form input) and returns a trimmed, de-duplicated list.
 */
export const aliasesSchema = z
  .union([z.array(z.string()), z.string()])
  .transform((value) => (typeof value === "string" ? value.split(",") : value))
  .transform((values) => [...new Set(values.map((alias) => alias.trim()).filter(Boolean))])
  .pipe(z.array(z.string().max(MAX_ALIAS_LENGTH)).max(MAX_ALIASES, `At most ${MAX_ALIASES} alternative names`));
