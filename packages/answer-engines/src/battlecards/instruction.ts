import { z } from "zod";
import { AnswerEngineError } from "../errors";
import { BATTLECARD_SECTIONS, type BattlecardRequest, type DraftBullet } from "./types";

const SECTION_GUIDE = [
  "summary: who they are in AI answers and how visible they are compared with us",
  "strengths: what answers and their pages credit them with",
  "weaknesses: criticism in answers, gaps or limits shown by the evidence",
  "pricing: their plans and prices",
  "recent_moves: recent changes to their pages, plans or features",
  "talk_track: how our sales team can position against them, based only on the evidence",
].join("\n- ");

/** Asks for short, cited bullets written only from the evidence pack. */
export function buildBattlecardInstruction(request: BattlecardRequest): string {
  return [
    `Write a sales battlecard for ${request.brandName}'s team about the competitor ${request.competitorName}.`,
    `Use ONLY the numbered evidence below. Do not use your own knowledge of either company.`,
    `Every bullet must cite the ids of the evidence it is based on. Do not state any number, price or percentage that is not in the cited evidence.`,
    `If the evidence says nothing for a section, write no bullets for it.`,
    ``,
    `Sections:\n- ${SECTION_GUIDE}`,
    `At most 5 bullets per section, each one sentence of at most 40 words.`,
    ``,
    `Evidence:`,
    ...request.evidence.map((item) => `[${item.id}] ${item.text}`),
  ].join("\n");
}

const battlecardSchema = z.object({
  bullets: z
    .array(
      z.object({
        section: z.enum(BATTLECARD_SECTIONS),
        text: z.string().trim().min(1).max(2000),
        cites: z.array(z.string().trim()).max(20),
      }),
    )
    .max(100),
});

/** Validates the model's JSON output. Malformed output is an invalid response, never guessed at. */
export function parseBattlecard(text: string): DraftBullet[] {
  let json: unknown = null;
  try {
    json = JSON.parse(text);
  } catch {
    // Reported below.
  }
  const parsed = battlecardSchema.safeParse(json);
  if (!parsed.success) throw new AnswerEngineError("invalid_response", "The model returned a malformed battlecard");
  return parsed.data.bullets;
}

export const BATTLECARD_RESPONSE_SCHEMA = {
  type: "OBJECT",
  properties: {
    bullets: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          section: { type: "STRING", enum: [...BATTLECARD_SECTIONS] },
          text: { type: "STRING" },
          cites: { type: "ARRAY", items: { type: "STRING" } },
        },
        required: ["section", "text", "cites"],
        propertyOrdering: ["section", "text", "cites"],
      },
    },
  },
  required: ["bullets"],
} as const;
