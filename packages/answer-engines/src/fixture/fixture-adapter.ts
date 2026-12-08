import { z } from "zod";
import { AnswerEngineError } from "../errors";
import type { AnswerEngineAdapter, EngineCapabilities, NormalizedCitation, PromptRunInput, RawAnswer } from "../types";

export interface FixtureAnswer {
  text: string;
  citations: NormalizedCitation[];
}

export type FixtureResponder = (input: PromptRunInput) => FixtureAnswer;

const fixturePayloadSchema = z.object({
  text: z.string(),
  citations: z.array(z.object({ url: z.string(), title: z.string().nullable(), inline: z.boolean() })),
});

const CAPABILITIES: EngineCapabilities = {
  engine: "fixture",
  label: "Fixture (test data)",
  collectionMethod: "fixture",
  supportsCitations: true,
  supportsLocation: false,
  provenanceNote: "Synthetic test data. Not collected from any AI engine.",
};

const defaultResponder: FixtureResponder = (input) => ({
  text: `Fixture answer for "${input.prompt}". This text is synthetic and contains no real recommendations.`,
  citations: [],
});

/** Deterministic adapter for tests and labelled demos. Never enabled for real monitoring. */
export class FixtureAdapter implements AnswerEngineAdapter {
  readonly capabilities = CAPABILITIES;

  constructor(private readonly respond: FixtureResponder = defaultResponder) {}

  runPrompt(input: PromptRunInput): Promise<RawAnswer> {
    return Promise.resolve({
      engine: CAPABILITIES.engine,
      model: "fixture",
      collectionMethod: CAPABILITIES.collectionMethod,
      providerResponseId: null,
      collectedAt: new Date(),
      payload: JSON.stringify(this.respond(input)),
    });
  }

  normalize(raw: RawAnswer) {
    const parsed = fixturePayloadSchema.safeParse(JSON.parse(raw.payload));
    if (!parsed.success) throw new AnswerEngineError("invalid_response", "Invalid fixture payload");
    return { ...parsed.data, searchQueries: [], usage: { inputTokens: null, outputTokens: null, toolCalls: 0 } };
  }
}
