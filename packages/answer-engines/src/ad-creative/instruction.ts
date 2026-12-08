import { z } from "zod";
import { AnswerEngineError } from "../errors";
import type { AdCreativeRequest, DraftAdVariant } from "./types";

const PLATFORM_GUIDE: Record<AdCreativeRequest["platform"], string[]> = {
  meta: [
    "Platform: Meta (Facebook and Instagram) single-image or video ad.",
    "primaryText: the text above the image, ideally at most 125 characters.",
    "headlines: exactly 1 headline of at most 40 characters.",
    "descriptions: 0 or 1 description of at most 30 characters.",
    "cta: one of LEARN_MORE, SHOP_NOW, SIGN_UP, GET_OFFER, BOOK_NOW, CONTACT_US, DOWNLOAD, SUBSCRIBE, GET_QUOTE, APPLY_NOW.",
  ],
  google_rsa: [
    "Platform: Google Search responsive search ad.",
    "primaryText: leave empty.",
    "headlines: 10 to 15 headlines, each at most 30 characters, each able to stand alone in any order.",
    "descriptions: 3 or 4 descriptions, each at most 90 characters.",
    "cta: leave empty.",
  ],
  linkedin: [
    "Platform: LinkedIn single-image sponsored content for a business audience.",
    "primaryText: the introductory text, ideally at most 150 characters (never more than 600).",
    "headlines: exactly 1 headline, ideally at most 70 characters.",
    "descriptions: 0 or 1 description of at most 100 characters.",
    "cta: one of LEARN_MORE, SIGN_UP, REGISTER, DOWNLOAD, REQUEST_DEMO, SUBSCRIBE, APPLY.",
  ],
};

/** Asks for distinct ad variants that state only facts from the evidence and never copy competitors. */
export function buildAdCreativeInstruction(request: AdCreativeRequest): string {
  return [
    `Write ${request.variants} distinct ad variant${request.variants === 1 ? "" : "s"} for ${request.brandName}.`,
    ...PLATFORM_GUIDE[request.platform],
    ``,
    `Brief:`,
    `- Objective: ${request.objective}`,
    `- Audience: ${request.audience}`,
    request.offer ? `- Offer: ${request.offer}` : `- Offer: none stated; do not invent one`,
    request.tone ? `- Tone: ${request.tone}` : `- Tone: clear and confident`,
    request.landingUrl ? `- Landing page: ${request.landingUrl}` : ``,
    ``,
    `Rules:`,
    `- Every factual statement about ${request.brandName} must come from the numbered evidence; list the ids you used in cites.`,
    `- Do not state any number, price, percentage, award or customer name that is not in the cited evidence.`,
    `- No superlatives you cannot prove ("best", "#1", "guaranteed"), and do not address the reader's personal characteristics (health, finances, age, ethnicity, religion).`,
    `- Each variant takes a different angle (for example a benefit, a pain point, social proof from the evidence, or the offer); name it in angle.`,
    request.competitorAds.length
      ? `- The competitor ads below are for differentiation only. Do not copy or closely paraphrase their wording.`
      : ``,
    ``,
    `Evidence:`,
    ...request.evidence.map((item) => `[${item.id}] ${item.text}`),
    ...(request.competitorAds.length
      ? [``, `Competitor ads (do not copy):`, ...request.competitorAds.map((ad) => `[${ad.id}] ${ad.text}`)]
      : []),
  ]
    .filter((line, i, all) => line !== `` || all[i - 1] !== ``)
    .join("\n");
}

const variantSchema = z.object({
  angle: z.string().trim().max(200).default(""),
  primaryText: z.string().trim().max(5000).default(""),
  headlines: z.array(z.string().trim().max(500)).max(30).default([]),
  descriptions: z.array(z.string().trim().max(1000)).max(10).default([]),
  cta: z.string().trim().max(50).default(""),
  cites: z.array(z.string().trim()).max(30).default([]),
});
const creativeSchema = z.object({ variants: z.array(variantSchema).max(20) });

/** Validates the model's JSON output. Malformed output is an invalid response, never guessed at. */
export function parseAdCreative(text: string): DraftAdVariant[] {
  let json: unknown = null;
  try {
    json = JSON.parse(text);
  } catch {
    // Reported below.
  }
  const parsed = creativeSchema.safeParse(json);
  if (!parsed.success) throw new AnswerEngineError("invalid_response", "The model returned malformed ad copy");
  return parsed.data.variants;
}

export const AD_CREATIVE_RESPONSE_SCHEMA = {
  type: "OBJECT",
  properties: {
    variants: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          angle: { type: "STRING" },
          primaryText: { type: "STRING" },
          headlines: { type: "ARRAY", items: { type: "STRING" } },
          descriptions: { type: "ARRAY", items: { type: "STRING" } },
          cta: { type: "STRING" },
          cites: { type: "ARRAY", items: { type: "STRING" } },
        },
        required: ["angle", "primaryText", "headlines", "descriptions", "cta", "cites"],
        propertyOrdering: ["angle", "primaryText", "headlines", "descriptions", "cta", "cites"],
      },
    },
  },
  required: ["variants"],
} as const;
