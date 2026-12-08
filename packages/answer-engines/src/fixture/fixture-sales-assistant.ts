import { parseSalesAssistantReply } from "../sales-assistant/instruction";
import type { ParsedAssistantReply, SalesAssistant, SalesAssistantRequest } from "../sales-assistant/types";
import type { RawAnswer } from "../types";

export type FixtureAssistantResponder = (request: SalesAssistantRequest) => {
  reply: string;
  cites: string[];
  offerContact: boolean;
};

/** Repeats the first evidence item; asks for contact details when the question mentions a demo. */
const defaultResponder: FixtureAssistantResponder = (request) => {
  const first = request.evidence[0];
  if (/demo|call|quote/i.test(request.question) || !first)
    return {
      reply: "Synthetic test reply: the team can help with that. Leave your email?",
      cites: [],
      offerContact: true,
    };
  return { reply: `Synthetic test reply: ${first.text}`, cites: [first.id], offerContact: false };
};

/** Deterministic assistant for tests and labelled demos. Its output is synthetic. */
export class FixtureSalesAssistant implements SalesAssistant {
  readonly engine = "fixture";
  readonly label = "Fixture (test data)";

  constructor(private readonly respond: FixtureAssistantResponder = defaultResponder) {}

  answer(request: SalesAssistantRequest): Promise<RawAnswer> {
    return Promise.resolve({
      engine: this.engine,
      model: "fixture",
      collectionMethod: "fixture",
      providerResponseId: null,
      collectedAt: new Date(),
      payload: JSON.stringify(this.respond(request)),
    });
  }

  parse(raw: RawAnswer): ParsedAssistantReply {
    return { ...parseSalesAssistantReply(raw.payload), usage: { inputTokens: null, outputTokens: null } };
  }
}
