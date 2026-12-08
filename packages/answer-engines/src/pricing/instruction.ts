import { z } from "zod";
import { AnswerEngineError } from "../errors";
import type { CitedPlan, PricingRequest } from "./types";

/** Lines sent to the model; long pages are cut to bound cost. */
export const MAX_PRICING_LINES = 1500;
const MAX_LINE_CHARS = 200;
const MAX_PRICE_LINES = 3;

/**
 * Asks for plans as line references. Prices are read from the cited lines by code, so the model
 * cannot introduce a number that is not on the page.
 */
export function buildPricingInstruction(request: PricingRequest): string {
  const numbered = request.lines
    .slice(0, MAX_PRICING_LINES)
    .map((line, index) => `[${index + 1}] ${line.slice(0, MAX_LINE_CHARS)}`);
  return [
    `You read the text of ${request.competitorName}'s pricing page and list its pricing plans (tiers).`,
    `Use only the page text below. Do not use your own knowledge of the company's prices.`,
    ``,
    `For each plan return:`,
    `- name: the plan name exactly as written, e.g. "Pro" or "Enterprise".`,
    `- nameLine: the number of the line where that plan name appears as the plan's heading.`,
    `- priceLines: 1 to ${MAX_PRICE_LINES} numbers of lines in that plan's section that state its price or price basis (e.g. "$49/month", "Free", "Contact sales", "Custom pricing"). Empty if the page gives none.`,
    ``,
    `List each plan once, in page order. Ignore add-ons, FAQs, testimonials and feature comparison tables.`,
    `If the page shows no plans, return an empty list.`,
    ``,
    `Page text, one numbered line each:`,
    ...numbered,
  ].join("\n");
}

const pricingSchema = z.object({
  plans: z
    .array(
      z.object({
        // Generous on purpose: one over-long name is dropped by verification, not the whole response.
        name: z.string().trim().min(1).max(500),
        nameLine: z.number().int(),
        priceLines: z.array(z.number().int()).max(10),
      }),
    )
    .max(100),
});

/** Validates the model's JSON output. Malformed output is an invalid response, never guessed at. */
export function parsePricingPlans(text: string): CitedPlan[] {
  let json: unknown = null;
  try {
    json = JSON.parse(text);
  } catch {
    // Reported below.
  }
  const parsed = pricingSchema.safeParse(json);
  if (!parsed.success) throw new AnswerEngineError("invalid_response", "The model returned malformed pricing");
  return parsed.data.plans;
}

/** Gemini responseSchema (OpenAPI subset) matching pricingSchema. */
export const PRICING_RESPONSE_SCHEMA = {
  type: "OBJECT",
  properties: {
    plans: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          name: { type: "STRING" },
          nameLine: { type: "INTEGER" },
          priceLines: { type: "ARRAY", items: { type: "INTEGER" } },
        },
        required: ["name", "nameLine", "priceLines"],
        propertyOrdering: ["name", "nameLine", "priceLines"],
      },
    },
  },
  required: ["plans"],
} as const;
