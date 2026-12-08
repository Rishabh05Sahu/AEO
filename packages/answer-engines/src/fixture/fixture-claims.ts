import { parseClaimCheck } from "../claims/instruction";
import type { ClaimChecker, ClaimCheckRequest, ClaimJudgement, ParsedClaimCheck } from "../claims/types";
import { segmentAnswer } from "../sentiment/segments";
import type { RawAnswer } from "../types";

export type FixtureClaimResponder = (request: ClaimCheckRequest) => ClaimJudgement[];

/**
 * Synthetic: a segment naming the brand "contradicts" a pricing claim when it states a $ amount
 * the claim does not contain, and "supports" it when it states one the claim contains.
 */
const defaultResponder: FixtureClaimResponder = (request) => {
  const segments = segmentAnswer(request.answerText);
  return request.claims.flatMap((claim) => {
    if (claim.type !== "pricing") return [];
    return segments.flatMap((segment, index): ClaimJudgement[] => {
      const amount = /\$\d+/.exec(segment)?.[0];
      if (!amount || !segment.includes(request.brandName)) return [];
      return [
        { claimId: claim.id, verdict: claim.text.includes(amount) ? "supports" : "contradicts", evidence: [index + 1] },
      ];
    });
  });
};

/** Deterministic checker for tests and labelled demos. Its output is synthetic. */
export class FixtureClaimChecker implements ClaimChecker {
  readonly engine = "fixture";
  readonly label = "Fixture (test data)";

  constructor(private readonly respond: FixtureClaimResponder = defaultResponder) {}

  check(request: ClaimCheckRequest): Promise<RawAnswer> {
    return Promise.resolve({
      engine: this.engine,
      model: "fixture",
      collectionMethod: "fixture",
      providerResponseId: null,
      collectedAt: new Date(),
      payload: JSON.stringify({ judgements: this.respond(request) }),
    });
  }

  parse(raw: RawAnswer): ParsedClaimCheck {
    return { judgements: parseClaimCheck(raw.payload), usage: { inputTokens: null, outputTokens: null } };
  }
}
