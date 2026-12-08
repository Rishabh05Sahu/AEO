import type { RawAnswer } from "../types";

/** Bump when the instruction or schema changes. */
export const ENTITY_EXTRACTOR_VERSION = "entities-v3";

export interface EntityRequest {
  answerText: string;
  /** Companies already tracked (brand and competitors); the model is asked to skip them. */
  known: string[];
  /** What the tracked brand sells, when known; used to judge which companies compete. */
  category: string | null;
}

/** A company or product named in the answer, with the segments (see segmentAnswer) naming it. */
export interface FoundEntity {
  name: string;
  evidence: number[];
  /** Model judgement: presented as an alternative for the same need, not a complementary tool. */
  competes: boolean;
}

export interface ParsedEntities {
  entities: FoundEntity[];
  usage: { inputTokens: number | null; outputTokens: number | null };
}

/** Lists the companies and products an answer names. Raw responses are kept like answers. */
export interface EntityExtractor {
  readonly engine: string;
  readonly label: string;
  extract(request: EntityRequest, signal?: AbortSignal): Promise<RawAnswer>;
  parse(raw: RawAnswer): ParsedEntities;
}
