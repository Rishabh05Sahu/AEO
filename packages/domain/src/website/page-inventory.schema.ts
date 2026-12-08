import { defineJob } from "@acknowleg/jobs";
import { z } from "zod";
import { PAGE_TYPES } from "./classify-page";

export const pageInventoryJob = defineJob({
  name: "website.page-inventory",
  input: z.object({ brandId: z.uuid() }),
  retryLimit: 1,
  retryDelaySeconds: 60,
  timeoutSeconds: 300,
  concurrency: 2,
});

export const pageInventoryOutputSchema = z.object({
  usedDefaultLocation: z.boolean(),
  files: z.array(
    z.object({
      url: z.string(),
      status: z.number().int().nullable(),
      kind: z.enum(["urlset", "index", "unknown", "error"]),
      urls: z.number().int(),
      error: z.string().nullable(),
    }),
  ),
  pages: z.number().int(),
  /** Pages not listed by any earlier inventory of this brand (0 on the first inventory). */
  newPages: z.number().int(),
  firstInventory: z.boolean(),
  offSite: z.number().int(),
  truncated: z.boolean(),
  byType: z.partialRecord(z.enum(PAGE_TYPES), z.number().int()),
});

export type PageInventoryOutput = z.infer<typeof pageInventoryOutputSchema>;
