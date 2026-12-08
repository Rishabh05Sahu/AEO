import type { RawAnswer } from "../types";

/** Bump when the instructions or schemas change. */
export const ANALYST_VERSION = "analyst-v1";

export interface AnalystToolSpec {
  name: string;
  description: string;
  args: { name: string; description: string }[];
}

/** One executed tool call: facts are sentences written by code from the organization's data. */
export interface ToolResult {
  /** "T1", "T2", …; answers cite these. */
  id: string;
  tool: string;
  facts: string[];
}

export interface AnalystTurn {
  question: string;
  answer: string;
}

export interface PlanRequest {
  brandName: string;
  question: string;
  history: AnalystTurn[];
  tools: AnalystToolSpec[];
  /** Results of earlier rounds (empty in the first). */
  results: ToolResult[];
}

export interface PlannedCall {
  tool: string;
  args: { name: string; value: string }[];
}

export interface ComposeRequest {
  brandName: string;
  question: string;
  history: AnalystTurn[];
  results: ToolResult[];
}

export interface Composition {
  paragraphs: { text: string; cites: string[] }[];
  actions: { title: string; cites: string[] }[];
  limitations: string;
}

export interface Usage {
  inputTokens: number | null;
  outputTokens: number | null;
}

/** Chooses read-only tools, then writes an answer from their results only. */
export interface AnalystModel {
  readonly engine: string;
  readonly label: string;
  plan(request: PlanRequest, signal?: AbortSignal): Promise<RawAnswer>;
  parsePlan(raw: RawAnswer): { calls: PlannedCall[]; usage: Usage };
  compose(request: ComposeRequest, signal?: AbortSignal): Promise<RawAnswer>;
  parseComposition(raw: RawAnswer): Composition & { usage: Usage };
}
