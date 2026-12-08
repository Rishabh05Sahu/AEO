import { z } from "zod";
import { AnswerEngineError } from "../errors";
import { CONTENT_BLOCK_TYPES, type ContentBlock, type ContentRequest, type ContentType } from "./types";

const TYPE_GUIDE: Record<ContentType, string> = {
  article: "an article that answers the questions directly, one section per question or theme",
  faq: "an FAQ page: a short introduction, then each question as an h3 followed by a direct answer",
  comparison:
    "a fair comparison page: overview of both, then sections comparing them on the dimensions the evidence covers",
  landing: "a landing page: what it is, who it is for, key capabilities, then answers to common questions",
};

/** The brief and evidence as an instruction; the page may state facts only from the evidence. */
export function buildContentInstruction(request: ContentRequest): string {
  return [
    `Write ${TYPE_GUIDE[request.contentType]} for ${request.brandName}, titled "${request.title}".`,
    request.audience ? `Audience: ${request.audience}.` : "",
    `Write it so AI assistants can quote it: start with a 2-3 sentence direct answer, use descriptive headings, short paragraphs, and end with an h2 "Frequently asked questions" whose questions are h3 blocks each followed by a p answer.`,
    `Facts: use ONLY the numbered evidence below. Every block that states a fact (a price, number, feature, integration, certification or comparison) must cite the evidence ids it relies on. Do not state any number, price or percentage that is not in the cited evidence. Do not invent customers, quotes or statistics. If the evidence does not cover something, say less rather than guess.`,
    `Blocks: h2 and h3 are headings, p is a paragraph (at most 80 words), li is one bullet. Do not repeat the title as a heading. Plain text only, no Markdown.`,
    `Also write a meta description of at most 155 characters.`,
    request.targetQuestions.length
      ? `Questions the page must answer:\n${request.targetQuestions.map((q) => `- ${q}`).join("\n")}`
      : "",
    request.outline.length
      ? `Use these h2 sections, in this order:\n${request.outline.map((h) => `- ${h}`).join("\n")}`
      : "",
    ``,
    `Evidence:`,
    ...(request.evidence.length ? request.evidence.map((item) => `[${item.id}] ${item.text}`) : ["(none)"]),
  ]
    .filter((line, index, all) => line !== "" || all[index - 1] !== "")
    .join("\n");
}

const contentSchema = z.object({
  metaDescription: z.string().trim().max(1000),
  blocks: z
    .array(
      z.object({
        type: z.enum(CONTENT_BLOCK_TYPES),
        text: z.string().trim().min(1).max(4000),
        cites: z.array(z.string().trim()).max(20),
      }),
    )
    .min(1)
    .max(300),
});

/** Validates the model's JSON output. Malformed output is an invalid response, never guessed at. */
export function parseContent(text: string): { metaDescription: string; blocks: ContentBlock[] } {
  let json: unknown = null;
  try {
    json = JSON.parse(text);
  } catch {
    // Reported below.
  }
  const parsed = contentSchema.safeParse(json);
  if (!parsed.success) throw new AnswerEngineError("invalid_response", "The model returned a malformed draft");
  return parsed.data;
}

export const CONTENT_RESPONSE_SCHEMA = {
  type: "OBJECT",
  properties: {
    metaDescription: { type: "STRING" },
    blocks: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          type: { type: "STRING", enum: [...CONTENT_BLOCK_TYPES] },
          text: { type: "STRING" },
          cites: { type: "ARRAY", items: { type: "STRING" } },
        },
        required: ["type", "text", "cites"],
        propertyOrdering: ["type", "text", "cites"],
      },
    },
  },
  required: ["metaDescription", "blocks"],
  propertyOrdering: ["metaDescription", "blocks"],
} as const;
