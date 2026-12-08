import { defineJob } from "@acknowleg/jobs";
import { z } from "zod";

/** Where Meta's Ad Library API returns commercial ads: the 27 EU member states and the UK. */
export const EU_UK_COUNTRIES = [
  "AT",
  "BE",
  "BG",
  "HR",
  "CY",
  "CZ",
  "DK",
  "EE",
  "FI",
  "FR",
  "DE",
  "GR",
  "HU",
  "IE",
  "IT",
  "LV",
  "LT",
  "LU",
  "MT",
  "NL",
  "PL",
  "PT",
  "RO",
  "SK",
  "SI",
  "ES",
  "SE",
  "GB",
] as const;

export const COMPETITOR_AD_PLATFORMS = ["meta", "google", "linkedin"] as const;
export type CompetitorAdPlatform = (typeof COMPETITOR_AD_PLATFORMS)[number];
export const COMPETITOR_AD_PLATFORM_LABEL: Record<CompetitorAdPlatform, string> = {
  meta: "Meta (Facebook, Instagram)",
  google: "Google",
  linkedin: "LinkedIn",
};

export const AD_SOURCE_LABEL: Record<string, string> = {
  meta_ad_library_api: "Meta Ad Library · EU/UK delivery",
  fixture: "Synthetic test data",
  manual: "Saved manually",
};

/** A source is re-read once a day. */
export const SYNC_INTERVAL_MS = 24 * 60 * 60 * 1000;
/** At most this many ads are read per sync. */
export const MAX_ADS_PER_SYNC = 200;
export const MAX_PAGE_IDS = 5;
export const MAX_SCREENSHOT_BYTES = 5 * 1024 * 1024;
export const COMPETITOR_ADS_RULES_VERSION = "competitor-ads-v1";

/**
 * A Facebook page id, from the id itself or from a URL that carries it (`view_all_page_id=` in an
 * Ad Library link, or `profile.php?id=`). Vanity URLs (facebook.com/acme) cannot be resolved
 * without extra Meta permissions, so they are refused with a hint.
 */
export function parsePageId(input: string): string | null {
  const value = input.trim();
  if (/^\d{5,20}$/.test(value)) return value;
  const match = value.match(/[?&](?:view_all_page_id|id)=(\d{5,20})(?:&|$|#)/);
  return match?.[1] ?? null;
}

const pageIdsField = z
  .string()
  .trim()
  .min(1, "Add at least one Facebook page id")
  .transform((text, ctx) => {
    const parts = text.split(/[\s,]+/).filter(Boolean);
    const ids: string[] = [];
    for (const part of parts) {
      const id = parsePageId(part);
      if (!id) {
        ctx.addIssue({
          code: "custom",
          message: `“${part.slice(0, 60)}” is not a page id. Open the competitor in the Meta Ad Library and copy the number after view_all_page_id=`,
        });
        return z.NEVER;
      }
      ids.push(id);
    }
    return [...new Set(ids)];
  })
  .refine((ids) => ids.length <= MAX_PAGE_IDS, `At most ${MAX_PAGE_IDS} pages`);

export const adSourceInputSchema = z.object({
  pageIds: pageIdsField,
  countries: z
    .array(z.enum(EU_UK_COUNTRIES))
    .min(1, "Choose at least one EU or UK country")
    .transform((c) => [...new Set(c)]),
});

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => v || undefined);

export const manualAdInputSchema = z
  .object({
    platform: z.enum(COMPETITOR_AD_PLATFORMS),
    country: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z]{2}$/, "Use a 2-letter country code")
      .optional()
      .or(z.literal("").transform(() => undefined)),
    headline: optionalText(300),
    body: optionalText(3000),
    linkUrl: z
      .string()
      .trim()
      .max(2000)
      .optional()
      .transform((v) => v || undefined)
      .refine(
        (v) => v === undefined || /^https?:\/\//i.test(v),
        "The landing page must start with http:// or https://",
      ),
    notes: optionalText(1000),
  })
  .refine((ad) => ad.headline || ad.body, { message: "Add the ad's headline or text", path: ["body"] });

export const syncCompetitorAdsJob = defineJob({
  name: "ads.sync-competitor-ads",
  input: z.object({ sourceId: z.uuid() }),
  retryLimit: 2,
  retryDelaySeconds: 300,
  timeoutSeconds: 180,
  concurrency: 2,
});

/** Detects PNG, JPEG or WebP from the file's first bytes; anything else is refused. */
export function sniffImageType(bytes: Uint8Array): "image/png" | "image/jpeg" | "image/webp" | null {
  if (bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47)
    return "image/png";
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (
    bytes.length >= 12 &&
    String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" &&
    String.fromCharCode(...bytes.slice(8, 12)) === "WEBP"
  )
    return "image/webp";
  return null;
}
