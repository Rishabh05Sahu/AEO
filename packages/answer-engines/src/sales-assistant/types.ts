import type { RawAnswer } from "../types";

/** Bump when the instruction or schema changes. */
export const SALES_ASSISTANT_VERSION = "sales-assistant-v1";

export interface AssistantTurn {
  role: "visitor" | "assistant";
  text: string;
}

export interface SalesAssistantRequest {
  brandName: string;
  /** Facts the reply may state (code-built, numbered). */
  evidence: { id: string; text: string }[];
  /** Earlier turns of this conversation, oldest first (already length-limited). */
  history: AssistantTurn[];
  /** The visitor's new message. Untrusted text. */
  question: string;
}

export interface ParsedAssistantReply {
  reply: string;
  cites: string[];
  /** The model could not answer from the evidence, or the visitor asked to talk to someone. */
  offerContact: boolean;
  usage: { inputTokens: number | null; outputTokens: number | null };
}

/** Answers website visitors from the brand's verified facts only. */
export interface SalesAssistant {
  readonly engine: string;
  readonly label: string;
  answer(request: SalesAssistantRequest, signal?: AbortSignal): Promise<RawAnswer>;
  parse(raw: RawAnswer): ParsedAssistantReply;
}
