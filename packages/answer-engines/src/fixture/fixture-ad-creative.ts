import { parseAdCreative } from "../ad-creative/instruction";
import type { AdCreativeRequest, AdCreativeWriter, DraftAdVariant, ParsedAdCreative } from "../ad-creative/types";
import type { RawAnswer } from "../types";

export type FixtureAdCreativeResponder = (request: AdCreativeRequest) => DraftAdVariant[];

/** Short synthetic copy that fits every platform's limits and cites the first evidence item. */
const defaultResponder: FixtureAdCreativeResponder = (request) => {
  const cite = request.evidence[0]?.id ? [request.evidence[0].id] : [];
  return Array.from({ length: request.variants }, (_, i) => {
    if (request.platform === "google_rsa") {
      return {
        angle: `Synthetic angle ${i + 1}`,
        primaryText: "",
        headlines: ["Synthetic headline one", "Synthetic headline two", "Synthetic headline three"],
        descriptions: ["Synthetic test description one.", "Synthetic test description two."],
        cta: "",
        cites: cite,
      };
    }
    return {
      angle: `Synthetic angle ${i + 1}`,
      primaryText: `Synthetic test ad copy ${i + 1} for ${request.brandName}.`,
      headlines: ["Synthetic headline"],
      descriptions: [],
      cta: "LEARN_MORE",
      cites: cite,
    };
  });
};

/** Deterministic writer for tests and labelled demos. Its output is synthetic. */
export class FixtureAdCreativeWriter implements AdCreativeWriter {
  readonly engine = "fixture";
  readonly label = "Fixture (test data)";

  constructor(private readonly respond: FixtureAdCreativeResponder = defaultResponder) {}

  write(request: AdCreativeRequest): Promise<RawAnswer> {
    return Promise.resolve({
      engine: this.engine,
      model: "fixture",
      collectionMethod: "fixture",
      providerResponseId: null,
      collectedAt: new Date(),
      payload: JSON.stringify({ variants: this.respond(request) }),
    });
  }

  parse(raw: RawAnswer): ParsedAdCreative {
    return { variants: parseAdCreative(raw.payload), usage: { inputTokens: null, outputTokens: null } };
  }
}
