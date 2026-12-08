import { z } from "zod";
import { AnswerEngineError } from "../errors";
import { segmentAnswer } from "../sentiment/segments";
import type { EntityRequest, FoundEntity } from "./types";

const MAX_ENTITIES = 30;
const MAX_EVIDENCE = 3;

/** Asks for the software companies and products an answer names, cited by segment number. */
export function buildEntityInstruction(request: EntityRequest): string {
  const segments = segmentAnswer(request.answerText).map((segment, index) => `[${index + 1}] ${segment}`);
  const known = request.known.length ? request.known.join(", ") : "none";
  const need = request.category ? `what ${request.category} does` : `the same need as ${known}`;
  return [
    `List the software companies and products this AI assistant's answer names as options, vendors or tools.`,
    `Use only the answer below; do not add companies it does not name.`,
    `Skip these already-tracked companies: ${known}.`,
    `Skip generic categories ("CRM", "analytics tools"), open standards, programming languages and people.`,
    ``,
    `For each company or product return:`,
    `- name: exactly as written in the answer.`,
    `- evidence: the numbers of 1 to ${MAX_EVIDENCE} segments where it is named.`,
    `- competes: true if the answer presents it as an option a buyer could choose instead for ${need}; false for complementary or general tools (spreadsheets, CRMs, ad platforms, website builders) unless they serve that same need.`,
    `Return at most ${MAX_ENTITIES}, each once.`,
    ``,
    `Answer, split into numbered segments:`,
    ...segments,
  ].join("\n");
}

const entitySchema = z.object({
  entities: z
    .array(
      z.object({
        // Generous on purpose: one over-long name is dropped by verification, not the whole response.
        name: z.string().trim().min(1).max(500),
        evidence: z.array(z.number().int()).max(10),
        competes: z.boolean(),
      }),
    )
    .max(200),
});

/** Validates the model's JSON output. Malformed output is an invalid response, never guessed at. */
export function parseEntities(text: string): FoundEntity[] {
  let json: unknown = null;
  try {
    json = JSON.parse(text);
  } catch {
    // Reported below.
  }
  const parsed = entitySchema.safeParse(json);
  if (!parsed.success) throw new AnswerEngineError("invalid_response", "The model returned malformed entities");
  return parsed.data.entities;
}

export const ENTITY_RESPONSE_SCHEMA = {
  type: "OBJECT",
  properties: {
    entities: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          name: { type: "STRING" },
          evidence: { type: "ARRAY", items: { type: "INTEGER" } },
          competes: { type: "BOOLEAN" },
        },
        required: ["name", "evidence", "competes"],
        propertyOrdering: ["name", "evidence", "competes"],
      },
    },
  },
  required: ["entities"],
} as const;
