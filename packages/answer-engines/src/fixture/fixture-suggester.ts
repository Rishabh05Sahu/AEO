import { parseProposedPrompts } from "../suggestions/instruction";
import type { ParsedSuggestions, PromptSuggester, ProposedPrompt, SuggestionRequest } from "../suggestions/types";
import type { RawAnswer } from "../types";

export type FixtureSuggestionResponder = (request: SuggestionRequest) => ProposedPrompt[];

const defaultResponder: FixtureSuggestionResponder = (request) => [
  {
    text: `What are the best ${request.category} tools?`,
    intent: "category",
    rationale: "Synthetic test suggestion.",
  },
  {
    text: `Which ${request.category} tool suits a small team?`,
    intent: "use_case",
    rationale: "Synthetic test suggestion.",
  },
];

/** Deterministic suggester for tests and labelled demos. Its output is synthetic. */
export class FixtureSuggester implements PromptSuggester {
  readonly engine = "fixture";
  readonly label = "Fixture (test data)";

  constructor(private readonly respond: FixtureSuggestionResponder = defaultResponder) {}

  suggest(request: SuggestionRequest): Promise<RawAnswer> {
    return Promise.resolve({
      engine: this.engine,
      model: "fixture",
      collectionMethod: "fixture",
      providerResponseId: null,
      collectedAt: new Date(),
      payload: JSON.stringify({ prompts: this.respond(request) }),
    });
  }

  parse(raw: RawAnswer): ParsedSuggestions {
    return { prompts: parseProposedPrompts(raw.payload), usage: { inputTokens: null, outputTokens: null } };
  }
}
