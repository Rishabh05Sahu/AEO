import { parseSentimentResults } from "../sentiment/instruction";
import { segmentAnswer } from "../sentiment/segments";
import type { EntitySentiment, ParsedSentiment, SentimentAnalyzer, SentimentRequest } from "../sentiment/types";
import type { RawAnswer } from "../types";

export type FixtureSentimentResponder = (request: SentimentRequest) => EntitySentiment[];

/** Neutral for every entity, citing the first segment that names it. */
const defaultResponder: FixtureSentimentResponder = (request) => {
  const segments = segmentAnswer(request.answerText);
  return request.entities.map((entity) => {
    const index = segments.findIndex((segment) => segment.includes(entity.name));
    return { ref: entity.ref, label: "neutral", descriptors: [], evidence: index >= 0 ? [index + 1] : [] };
  });
};

/** Deterministic analyzer for tests and labelled demos. Its output is synthetic. */
export class FixtureSentimentAnalyzer implements SentimentAnalyzer {
  readonly engine = "fixture";
  readonly label = "Fixture (test data)";

  constructor(private readonly respond: FixtureSentimentResponder = defaultResponder) {}

  analyze(request: SentimentRequest): Promise<RawAnswer> {
    return Promise.resolve({
      engine: this.engine,
      model: "fixture",
      collectionMethod: "fixture",
      providerResponseId: null,
      collectedAt: new Date(),
      payload: JSON.stringify({ results: this.respond(request) }),
    });
  }

  parse(raw: RawAnswer): ParsedSentiment {
    return { results: parseSentimentResults(raw.payload), usage: { inputTokens: null, outputTokens: null } };
  }
}
