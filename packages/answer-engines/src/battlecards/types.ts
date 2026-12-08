import type { RawAnswer } from "../types";

/** Bump when the instruction or schema changes. */
export const BATTLECARD_WRITER_VERSION = "battlecard-v1";

export const BATTLECARD_SECTIONS = [
  "summary",
  "strengths",
  "weaknesses",
  "pricing",
  "recent_moves",
  "talk_track",
] as const;
export type BattlecardSection = (typeof BATTLECARD_SECTIONS)[number];

/** One fact from the evidence pack, built by code from measured or extracted data. */
export interface EvidenceItem {
  /** e.g. "E3"; bullets cite these. */
  id: string;
  text: string;
}

export interface BattlecardRequest {
  brandName: string;
  competitorName: string;
  evidence: EvidenceItem[];
}

export interface DraftBullet {
  section: BattlecardSection;
  text: string;
  cites: string[];
}

export interface ParsedBattlecard {
  bullets: DraftBullet[];
  usage: { inputTokens: number | null; outputTokens: number | null };
}

/** Writes battlecard bullets from an evidence pack; every bullet must cite evidence ids. */
export interface BattlecardWriter {
  readonly engine: string;
  readonly label: string;
  write(request: BattlecardRequest, signal?: AbortSignal): Promise<RawAnswer>;
  parse(raw: RawAnswer): ParsedBattlecard;
}
