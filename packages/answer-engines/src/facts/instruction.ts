import { z } from "zod";
import { AnswerEngineError } from "../errors";
import { MAX_PRICING_LINES } from "../pricing/instruction";
import { FACT_KINDS, type CitedFact, type FactRequest } from "./types";

const MAX_LINE_CHARS = 200;
const MAX_FACTS = 300;

/** Asks for capability and integration lines by number; the stored facts are the page's own text. */
export function buildFactInstruction(request: FactRequest): string {
  const numbered = request.lines
    .slice(0, MAX_PRICING_LINES)
    .map((line, index) => `[${index + 1}] ${line.slice(0, MAX_LINE_CHARS)}`);
  return [
    `You read the text of a page from ${request.competitorName}'s website and list what it says the product can do.`,
    `Use only the page text below; do not add anything from your own knowledge.`,
    ``,
    `Return facts of two kinds:`,
    `- kind "feature": a line that names one product capability (e.g. "Funnel analysis", "SAML single sign-on", "Session replay"). name: the capability as written in that line.`,
    `- kind "integration": a line naming another product it integrates with (e.g. "Salesforce", "Segment"). name: that product's name exactly as written in the line.`,
    `For each fact give line: the line number. Skip navigation, headings that are not capabilities, marketing slogans, testimonials, pricing and legal text.`,
    `Return at most ${MAX_FACTS} facts, each capability or integration once.`,
    ``,
    `Page text, one numbered line each:`,
    ...numbered,
  ].join("\n");
}

const factSchema = z.object({
  facts: z
    .array(z.object({ kind: z.enum(FACT_KINDS), line: z.number().int(), name: z.string().trim().min(1).max(500) }))
    .max(600),
});

/** Validates the model's JSON output. Malformed output is an invalid response, never guessed at. */
export function parseFacts(text: string): CitedFact[] {
  let json: unknown = null;
  try {
    json = JSON.parse(text);
  } catch {
    // Reported below.
  }
  const parsed = factSchema.safeParse(json);
  if (!parsed.success) throw new AnswerEngineError("invalid_response", "The model returned malformed facts");
  return parsed.data.facts;
}

export const FACT_RESPONSE_SCHEMA = {
  type: "OBJECT",
  properties: {
    facts: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          kind: { type: "STRING", enum: [...FACT_KINDS] },
          line: { type: "INTEGER" },
          name: { type: "STRING" },
        },
        required: ["kind", "line", "name"],
        propertyOrdering: ["kind", "line", "name"],
      },
    },
  },
  required: ["facts"],
} as const;
