import type { RawAnswer } from "../types";

/** Bump when the instruction or schema changes. */
export const CLAIM_CHECKER_VERSION = "claims-v1";

export const CLAIM_VERDICTS = ["contradicts", "supports"] as const;
export type ClaimVerdict = (typeof CLAIM_VERDICTS)[number];

export interface ClaimCheckRequest {
  brandName: string;
  answerText: string;
  /** The brand's own approved claims; the model cites their ids. */
  claims: { id: string; type: string; text: string }[];
}

/** One judgement: answer segments (see segmentAnswer) that support or contradict one brand claim. */
export interface ClaimJudgement {
  claimId: string;
  verdict: ClaimVerdict;
  evidence: number[];
}

export interface ParsedClaimCheck {
  judgements: ClaimJudgement[];
  usage: { inputTokens: number | null; outputTokens: number | null };
}

/** Compares what an answer says about the brand with the brand's own claims. */
export interface ClaimChecker {
  readonly engine: string;
  readonly label: string;
  check(request: ClaimCheckRequest, signal?: AbortSignal): Promise<RawAnswer>;
  parse(raw: RawAnswer): ParsedClaimCheck;
}
