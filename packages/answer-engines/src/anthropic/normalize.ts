import { z } from "zod";
import { AnswerEngineError } from "../errors";
import type { NormalizedAnswer, NormalizedCitation } from "../types";

/**
 * The stored Claude payload: every content block of the answer (across pause_turn continuations)
 * plus summed usage. Parsed tolerantly: unknown block types are skipped.
 */
const block = z.object({ type: z.string() }).passthrough();
const payloadSchema = z.object({
  content: z.array(block),
  usage: z
    .object({ input_tokens: z.number(), output_tokens: z.number(), web_search_requests: z.number() })
    .partial()
    .optional(),
});
const textBlock = z.object({
  type: z.literal("text"),
  text: z.string(),
  citations: z
    .array(z.object({ type: z.string(), url: z.string().optional(), title: z.string().nullable().optional() }))
    .nullable()
    .optional(),
});
const searchCall = z.object({
  type: z.literal("server_tool_use"),
  name: z.string(),
  input: z.object({ query: z.string().optional() }).passthrough().optional(),
});
const searchResult = z.object({
  type: z.literal("web_search_tool_result"),
  content: z.union([
    z.array(z.object({ type: z.string(), url: z.string(), title: z.string().nullable().optional() })),
    z.object({}).passthrough(),
  ]),
});

function cleanUrl(raw: string): string | null {
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    for (const key of [...url.searchParams.keys()]) if (key.startsWith("utm_")) url.searchParams.delete(key);
    return url.toString();
  } catch {
    return null;
  }
}

export function normalizeClaudeResponse(payload: string): NormalizedAnswer {
  let json: unknown = null;
  try {
    json = JSON.parse(payload);
  } catch {
    // Reported below.
  }
  const parsed = payloadSchema.safeParse(json);
  if (!parsed.success) throw new AnswerEngineError("invalid_response", "Unexpected Claude response shape");

  const texts: string[] = [];
  const citations = new Map<string, NormalizedCitation>();
  const consulted: { url: string; title: string | null }[] = [];
  const searchQueries: string[] = [];
  let toolCalls = 0;
  for (const raw of parsed.data.content) {
    const text = textBlock.safeParse(raw);
    if (text.success) {
      texts.push(text.data.text);
      for (const c of text.data.citations ?? []) {
        const url = c.type === "web_search_result_location" && c.url ? cleanUrl(c.url) : null;
        if (url && !citations.has(url)) citations.set(url, { url, title: c.title ?? null, inline: true });
      }
      continue;
    }
    const call = searchCall.safeParse(raw);
    if (call.success) {
      if (call.data.name === "web_search") toolCalls += 1;
      if (call.data.input?.query) searchQueries.push(call.data.input.query);
      continue;
    }
    const result = searchResult.safeParse(raw);
    // An error result is an object, a success a list of results.
    if (result.success && Array.isArray(result.data.content))
      for (const r of result.data.content)
        if (r.type === "web_search_result") consulted.push({ url: r.url, title: r.title ?? null });
  }
  for (const r of consulted) {
    const url = cleanUrl(r.url);
    if (url && !citations.has(url)) citations.set(url, { url, title: r.title, inline: false });
  }
  return {
    // Citations split the answer into many text blocks; they join without separators.
    text: texts.join("").trim(),
    citations: [...citations.values()],
    searchQueries: [...new Set(searchQueries)],
    usage: {
      inputTokens: parsed.data.usage?.input_tokens ?? null,
      outputTokens: parsed.data.usage?.output_tokens ?? null,
      toolCalls: parsed.data.usage?.web_search_requests ?? toolCalls,
    },
  };
}
