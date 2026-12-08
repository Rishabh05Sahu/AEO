import { parseEntities } from "../entities/instruction";
import type { EntityExtractor, EntityRequest, FoundEntity, ParsedEntities } from "../entities/types";
import { segmentAnswer } from "../sentiment/segments";
import type { RawAnswer } from "../types";

export type FixtureEntityResponder = (request: EntityRequest) => FoundEntity[];

/** Capitalized words that do not start a segment, excluding known names. Synthetic. */
const defaultResponder: FixtureEntityResponder = (request) => {
  const known = new Set(request.known.map((k) => k.toLowerCase()));
  const found = new Map<string, number[]>();
  segmentAnswer(request.answerText).forEach((segment, index) => {
    for (const word of segment.split(/\s+/).slice(1)) {
      const name = word.replace(/[^\p{L}\p{N}]/gu, "");
      if (/^\p{Lu}/u.test(name) && !known.has(name.toLowerCase()))
        found.set(name, [...(found.get(name) ?? []), index + 1]);
    }
  });
  return [...found].map(([name, evidence]) => ({ name, evidence: evidence.slice(0, 3), competes: true }));
};

/** Deterministic extractor for tests and labelled demos. Its output is synthetic. */
export class FixtureEntityExtractor implements EntityExtractor {
  readonly engine = "fixture";
  readonly label = "Fixture (test data)";

  constructor(private readonly respond: FixtureEntityResponder = defaultResponder) {}

  extract(request: EntityRequest): Promise<RawAnswer> {
    return Promise.resolve({
      engine: this.engine,
      model: "fixture",
      collectionMethod: "fixture",
      providerResponseId: null,
      collectedAt: new Date(),
      payload: JSON.stringify({ entities: this.respond(request) }),
    });
  }

  parse(raw: RawAnswer): ParsedEntities {
    return { entities: parseEntities(raw.payload), usage: { inputTokens: null, outputTokens: null } };
  }
}
