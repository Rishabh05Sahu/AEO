import { z } from "zod";
import { languageSchema } from "./languages";

export const countrySchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z]{2}$/, "Use a two-letter country code, e.g. US");

export const createPromptSchema = z.object({
  text: z.string().trim().min(5, "Prompt is too short").max(500),
  country: countrySchema.optional().default("US"),
  language: languageSchema.optional().default("en"),
});

export const updatePromptSchema = z.object({
  text: createPromptSchema.shape.text.optional(),
  country: countrySchema.optional(),
  language: languageSchema.optional(),
  isActive: z.boolean().optional(),
});
