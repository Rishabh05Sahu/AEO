import { defineJob } from "@statwide/jobs";
import { z } from "zod";
import { languageSchema } from "../languages";
import { countrySchema } from "../prompt.schema";

/** Suggestions requested per run; a reviewer can ask again for more. */
export const SUGGESTIONS_PER_RUN = 10;

export const discoverPromptsSchema = z.object({
  category: z.string().trim().min(3, "Describe what you sell in a few words").max(300),
  country: countrySchema.optional().default("US"),
  language: languageSchema.optional().default("en"),
});

export const discoverPromptsJob = defineJob({
  name: "prompts.discover",
  input: z.object({
    brandId: z.uuid(),
    category: z.string().max(300),
    country: z.string().length(2),
    // Older queued jobs have no language: English, as before A7.
    language: z.string().max(10).default("en"),
  }),
  retryLimit: 2,
  retryDelaySeconds: 30,
  timeoutSeconds: 120,
  concurrency: 2,
});

export const discoveryOutputSchema = z.object({
  engine: z.string(),
  model: z.string(),
  proposed: z.number().int(),
  added: z.number().int(),
  skipped: z.object({ duplicate: z.number().int(), branded: z.number().int(), invalid: z.number().int() }),
});

export type DiscoveryOutput = z.infer<typeof discoveryOutputSchema>;
