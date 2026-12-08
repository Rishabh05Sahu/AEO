import { AD_CREATIVE_PLATFORMS, type AdCreativePlatform } from "@acknowleg/answer-engines";
import { defineJob } from "@acknowleg/jobs";
import { z } from "zod";

export const CREATIVE_PLATFORM_LABEL: Record<AdCreativePlatform, string> = {
  meta: "Meta (Facebook, Instagram)",
  google_rsa: "Google Search (responsive search ad)",
  linkedin: "LinkedIn sponsored content",
};

/** Variants asked of the model per platform (an RSA variant is a whole set of headlines). */
export const VARIANTS_PER_PLATFORM: Record<AdCreativePlatform, number> = { meta: 4, google_rsa: 2, linkedin: 4 };
/** With fewer facts than this the model would have nothing to ground the copy in. */
export const MIN_CREATIVE_EVIDENCE = 3;
export const MAX_CONTEXT_ADS = 5;

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((v) => v || null);

export const creativeBriefSchema = z.object({
  platform: z.enum(AD_CREATIVE_PLATFORMS),
  objective: z.string().trim().min(3, "Say what the ad should achieve").max(300),
  audience: z.string().trim().min(3, "Say who the ad is for").max(300),
  offer: optionalText(300),
  tone: optionalText(100),
  landingUrl: z
    .string()
    .trim()
    .max(2000)
    .nullish()
    .transform((v) => v || null)
    .refine((v) => v === null || /^https:\/\//i.test(v), "The landing page must start with https://"),
  competitorAdIds: z.array(z.uuid()).max(MAX_CONTEXT_ADS, `At most ${MAX_CONTEXT_ADS} competitor ads`).default([]),
});
export type CreativeBrief = z.output<typeof creativeBriefSchema>;

export const variantDecisionSchema = z.object({ decision: z.enum(["approved", "rejected"]) });

export const generateCreativesJob = defineJob({
  name: "ads.generate-creatives",
  input: z.object({ setId: z.uuid() }),
  retryLimit: 1,
  retryDelaySeconds: 60,
  timeoutSeconds: 180,
  concurrency: 2,
});
