import type { EvidenceItem } from "../battlecards/types";
import type { RawAnswer } from "../types";

/** Bump when the instruction or schema changes. */
export const CONTENT_WRITER_VERSION = "content-v1";

export const CONTENT_TYPES = ["article", "faq", "comparison", "landing"] as const;
export type ContentType = (typeof CONTENT_TYPES)[number];

export const CONTENT_BLOCK_TYPES = ["h2", "h3", "p", "li"] as const;
export type ContentBlockType = (typeof CONTENT_BLOCK_TYPES)[number];

export interface ContentRequest {
  brandName: string;
  contentType: ContentType;
  title: string;
  audience: string | null;
  /** Questions people ask AI assistants that the page should answer. */
  targetQuestions: string[];
  /** Section headings the user wants, in order; may be empty. */
  outline: string[];
  /** Facts the draft may state: the brand's verified claims and, for comparisons, measured competitor data. */
  evidence: EvidenceItem[];
}

export interface ContentBlock {
  type: ContentBlockType;
  text: string;
  /** Evidence ids the block relies on; empty for framing text without facts. */
  cites: string[];
}

export interface ParsedContent {
  metaDescription: string;
  blocks: ContentBlock[];
  usage: { inputTokens: number | null; outputTokens: number | null };
}

/** Writes a draft page from a brief and an evidence pack; factual blocks cite evidence ids. */
export interface ContentWriter {
  readonly engine: string;
  readonly label: string;
  write(request: ContentRequest, signal?: AbortSignal): Promise<RawAnswer>;
  parse(raw: RawAnswer): ParsedContent;
}
