import { parseCell, type CellRequest, type CellWriter } from "../cells/cells";
import { AnswerEngineError } from "../errors";
import type { RawAnswer } from "../types";

export type FixtureCellResponder = (request: CellRequest) => string;

/**
 * Synthetic: echoes the first input value with a marker. An input containing "FAIL_ROW" fails,
 * so tests can check that one bad row does not stop the others.
 */
const defaultResponder: FixtureCellResponder = (request) => {
  const values = Object.values(request.inputs);
  if (values.some((v) => v.includes("FAIL_ROW"))) throw new AnswerEngineError("invalid_response", "Synthetic failure");
  return `fixture: ${values[0] ?? ""}`.slice(0, 200);
};

export class FixtureCellWriter implements CellWriter {
  readonly engine = "fixture";
  readonly label = "Fixture (test data)";

  constructor(private readonly respond: FixtureCellResponder = defaultResponder) {}

  write(request: CellRequest): Promise<RawAnswer> {
    try {
      return Promise.resolve({
        engine: this.engine,
        model: "fixture",
        collectionMethod: "fixture",
        providerResponseId: null,
        collectedAt: new Date(),
        payload: JSON.stringify({ value: this.respond(request) }),
      });
    } catch (error) {
      return Promise.reject(error instanceof Error ? error : new Error(String(error)));
    }
  }

  parse(raw: RawAnswer) {
    return { value: parseCell(raw.payload), usage: { inputTokens: null, outputTokens: null } };
  }
}
