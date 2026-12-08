import { parseComposition, parsePlan } from "../analyst/instruction";
import type { AnalystModel, ComposeRequest, Composition, PlannedCall, PlanRequest } from "../analyst/types";
import type { RawAnswer } from "../types";

export interface FixtureAnalystScript {
  plan?: (request: PlanRequest) => PlannedCall[];
  compose?: (request: ComposeRequest) => Composition;
}

/** First round: every tool without arguments; later rounds: nothing more. */
const defaultPlan = (request: PlanRequest): PlannedCall[] =>
  request.results.length
    ? []
    : request.tools.filter((t) => t.args.length === 0).map((t) => ({ tool: t.name, args: [] }));

/** One paragraph per tool result, quoting its first fact and citing it. Synthetic. */
const defaultCompose = (request: ComposeRequest): Composition => ({
  paragraphs: request.results.filter((r) => r.facts.length).map((r) => ({ text: r.facts[0]!, cites: [r.id] })),
  actions: [],
  limitations: request.results.length ? "" : "No data was available.",
});

const raw = (payload: unknown): RawAnswer => ({
  engine: "fixture",
  model: "fixture",
  collectionMethod: "fixture",
  providerResponseId: null,
  collectedAt: new Date(),
  payload: JSON.stringify(payload),
});

/** Deterministic analyst for tests and labelled demos. Scripts can simulate a manipulated model. */
export class FixtureAnalyst implements AnalystModel {
  readonly engine = "fixture";
  readonly label = "Fixture (test data)";

  constructor(private readonly script: FixtureAnalystScript = {}) {}

  plan(request: PlanRequest) {
    return Promise.resolve(raw({ calls: (this.script.plan ?? defaultPlan)(request) }));
  }

  parsePlan(answer: RawAnswer) {
    return { calls: parsePlan(answer.payload), usage: { inputTokens: null, outputTokens: null } };
  }

  compose(request: ComposeRequest) {
    return Promise.resolve(raw((this.script.compose ?? defaultCompose)(request)));
  }

  parseComposition(answer: RawAnswer) {
    return { ...parseComposition(answer.payload), usage: { inputTokens: null, outputTokens: null } };
  }
}
