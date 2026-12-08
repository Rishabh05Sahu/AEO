import { parsePricingPlans } from "../pricing/instruction";
import type { CitedPlan, ParsedPricing, PricingExtractor, PricingRequest } from "../pricing/types";
import type { RawAnswer } from "../types";

export type FixturePricingResponder = (request: PricingRequest) => CitedPlan[];

/** Each line containing a currency amount is a price; the line before it is the plan name. */
const defaultResponder: FixturePricingResponder = (request) =>
  request.lines.flatMap((line, index) =>
    index > 0 && /[$€£]\s?\d/.test(line)
      ? [{ name: request.lines[index - 1]!, nameLine: index, priceLines: [index + 1] }]
      : [],
  );

/** Deterministic extractor for tests and labelled demos. Its output is synthetic. */
export class FixturePricingExtractor implements PricingExtractor {
  readonly engine = "fixture";
  readonly label = "Fixture (test data)";

  constructor(private readonly respond: FixturePricingResponder = defaultResponder) {}

  extract(request: PricingRequest): Promise<RawAnswer> {
    return Promise.resolve({
      engine: this.engine,
      model: "fixture",
      collectionMethod: "fixture",
      providerResponseId: null,
      collectedAt: new Date(),
      payload: JSON.stringify({ plans: this.respond(request) }),
    });
  }

  parse(raw: RawAnswer): ParsedPricing {
    return { plans: parsePricingPlans(raw.payload), usage: { inputTokens: null, outputTokens: null } };
  }
}
