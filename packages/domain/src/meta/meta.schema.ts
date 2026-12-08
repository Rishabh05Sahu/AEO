import { defineJob } from "@acknowleg/jobs";
import { z } from "zod";

/** Days re-read on each sync: Meta restates recent days (attribution windows). */
export const SYNC_LOOKBACK_DAYS = 28;

export const metaSyncJob = defineJob({
  name: "meta.sync-insights",
  input: z.object({ accountId: z.uuid() }),
  retryLimit: 3,
  retryDelaySeconds: 300,
  timeoutSeconds: 600,
  concurrency: 2,
});

export const metaCapiJob = defineJob({
  name: "meta.capi-event",
  input: z.object({ leadId: z.uuid(), event: z.enum(["Lead", "QualifiedLead", "ConvertedLead"]) }),
  retryLimit: 5,
  retryDelaySeconds: 120,
  timeoutSeconds: 60,
  concurrency: 4,
});

export const metaFetchLeadJob = defineJob({
  name: "meta.fetch-lead",
  input: z.object({ connectionId: z.uuid(), leadgenId: z.string().regex(/^\d{1,30}$/) }),
  retryLimit: 5,
  retryDelaySeconds: 120,
  timeoutSeconds: 60,
  concurrency: 4,
});

export const metaAudienceJob = defineJob({
  name: "meta.sync-audience",
  input: z.object({ connectionId: z.uuid() }),
  retryLimit: 2,
  retryDelaySeconds: 300,
  timeoutSeconds: 900,
  concurrency: 1,
});
