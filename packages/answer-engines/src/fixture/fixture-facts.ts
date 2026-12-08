import { parseFacts } from "../facts/instruction";
import type { CitedFact, FactRequest, PageFactExtractor, ParsedFacts } from "../facts/types";
import type { RawAnswer } from "../types";

export type FixtureFactResponder = (request: FactRequest) => CitedFact[];

/** "Integrates with X" lines are integrations; other short lines after the first are features. Synthetic. */
const defaultResponder: FixtureFactResponder = (request) =>
  request.lines.flatMap((line, index): CitedFact[] => {
    const integration = /^Integrates with (.+)$/i.exec(line);
    if (integration) return [{ kind: "integration", line: index + 1, name: integration[1]!.trim() }];
    const words = line.split(/\s+/).length;
    return index > 0 && words >= 2 && words <= 6 ? [{ kind: "feature", line: index + 1, name: line }] : [];
  });

/** Deterministic extractor for tests and labelled demos. Its output is synthetic. */
export class FixtureFactExtractor implements PageFactExtractor {
  readonly engine = "fixture";
  readonly label = "Fixture (test data)";

  constructor(private readonly respond: FixtureFactResponder = defaultResponder) {}

  extract(request: FactRequest): Promise<RawAnswer> {
    return Promise.resolve({
      engine: this.engine,
      model: "fixture",
      collectionMethod: "fixture",
      providerResponseId: null,
      collectedAt: new Date(),
      payload: JSON.stringify({ facts: this.respond(request) }),
    });
  }

  parse(raw: RawAnswer): ParsedFacts {
    return { facts: parseFacts(raw.payload), usage: { inputTokens: null, outputTokens: null } };
  }
}
