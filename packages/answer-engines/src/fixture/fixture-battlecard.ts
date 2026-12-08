import { parseBattlecard } from "../battlecards/instruction";
import type { BattlecardRequest, BattlecardWriter, DraftBullet, ParsedBattlecard } from "../battlecards/types";
import type { RawAnswer } from "../types";

export type FixtureBattlecardResponder = (request: BattlecardRequest) => DraftBullet[];

/** One summary bullet per evidence item, quoting it and citing it. Synthetic. */
const defaultResponder: FixtureBattlecardResponder = (request) =>
  request.evidence.map((item) => ({ section: "summary", text: item.text, cites: [item.id] }));

/** Deterministic writer for tests and labelled demos. Its output is synthetic. */
export class FixtureBattlecardWriter implements BattlecardWriter {
  readonly engine = "fixture";
  readonly label = "Fixture (test data)";

  constructor(private readonly respond: FixtureBattlecardResponder = defaultResponder) {}

  write(request: BattlecardRequest): Promise<RawAnswer> {
    return Promise.resolve({
      engine: this.engine,
      model: "fixture",
      collectionMethod: "fixture",
      providerResponseId: null,
      collectedAt: new Date(),
      payload: JSON.stringify({ bullets: this.respond(request) }),
    });
  }

  parse(raw: RawAnswer): ParsedBattlecard {
    return { bullets: parseBattlecard(raw.payload), usage: { inputTokens: null, outputTokens: null } };
  }
}
