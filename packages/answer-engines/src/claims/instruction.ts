import { z } from "zod";
import { AnswerEngineError } from "../errors";
import { segmentAnswer } from "../sentiment/segments";
import { CLAIM_VERDICTS, type ClaimCheckRequest, type ClaimJudgement } from "./types";

const MAX_EVIDENCE = 3;

/** Asks which answer segments agree or disagree with which of the brand's own claims. */
export function buildClaimInstruction(request: ClaimCheckRequest): string {
  const segments = segmentAnswer(request.answerText).map((segment, index) => `[${index + 1}] ${segment}`);
  return [
    `You fact-check what an AI assistant's answer says about ${request.brandName} against the company's own approved claims.`,
    `Judge only statements the answer makes about ${request.brandName} (not about other companies).`,
    ``,
    `For each statement that clearly agrees or disagrees with one claim, return:`,
    `- claimId: the id of that claim.`,
    `- verdict: "contradicts" if the answer states something incompatible with the claim (e.g. a different price, a missing feature the claim says exists), "supports" if it states the same thing.`,
    `- evidence: the numbers of 1 to ${MAX_EVIDENCE} answer segments that make the statement.`,
    `Do not report statements the claims do not cover. Do not use your own knowledge of ${request.brandName}.`,
    ``,
    `Approved claims:`,
    ...request.claims.map((c) => `[${c.id}] (${c.type}) ${c.text}`),
    ``,
    `Answer, split into numbered segments:`,
    ...segments,
  ].join("\n");
}

const claimSchema = z.object({
  judgements: z
    .array(
      z.object({
        claimId: z.string().trim().min(1),
        verdict: z.enum(CLAIM_VERDICTS),
        evidence: z.array(z.number().int()).max(20),
      }),
    )
    .max(200),
});

/** Validates the model's JSON output. Malformed output is an invalid response, never guessed at. */
export function parseClaimCheck(text: string): ClaimJudgement[] {
  let json: unknown = null;
  try {
    json = JSON.parse(text);
  } catch {
    // Reported below.
  }
  const parsed = claimSchema.safeParse(json);
  if (!parsed.success) throw new AnswerEngineError("invalid_response", "The model returned a malformed claim check");
  return parsed.data.judgements;
}

export const CLAIM_RESPONSE_SCHEMA = {
  type: "OBJECT",
  properties: {
    judgements: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          claimId: { type: "STRING" },
          verdict: { type: "STRING", enum: [...CLAIM_VERDICTS] },
          evidence: { type: "ARRAY", items: { type: "INTEGER" } },
        },
        required: ["claimId", "verdict", "evidence"],
        propertyOrdering: ["claimId", "verdict", "evidence"],
      },
    },
  },
  required: ["judgements"],
} as const;
