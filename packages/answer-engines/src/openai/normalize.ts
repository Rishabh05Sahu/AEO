import { AnswerEngineError } from "../errors";
import type { NormalizedAnswer, NormalizedCitation } from "../types";
import { messageItem, outputText, responsesApiSchema, urlCitation, webSearchCallItem } from "./response-schema";

/** OpenAI appends tracking parameters to cited URLs; they are not part of the source identity. */
function cleanUrl(raw: string): string | null {
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    for (const key of [...url.searchParams.keys()]) {
      if (key.startsWith("utm_")) url.searchParams.delete(key);
    }
    return url.toString();
  } catch {
    return null;
  }
}

export function normalizeOpenAiResponse(payload: string): NormalizedAnswer {
  const parsed = responsesApiSchema.safeParse(safeJson(payload));
  if (!parsed.success) throw new AnswerEngineError("invalid_response", "Unexpected OpenAI response shape");
  const response = parsed.data;

  const texts: string[] = [];
  const citations = new Map<string, NormalizedCitation>();
  const searchQueries: string[] = [];
  const consultedSources: string[] = [];
  let toolCalls = 0;

  for (const item of response.output) {
    const message = messageItem.safeParse(item);
    if (message.success) {
      for (const part of message.data.content) {
        const text = outputText.safeParse(part);
        if (!text.success) continue;
        texts.push(text.data.text);
        for (const annotation of text.data.annotations) {
          const citation = urlCitation.safeParse(annotation);
          const url = citation.success ? cleanUrl(citation.data.url) : null;
          if (url && !citations.has(url)) {
            citations.set(url, { url, title: citation.data?.title ?? null, inline: true });
          }
        }
      }
      continue;
    }
    const search = webSearchCallItem.safeParse(item);
    if (!search.success) continue;
    toolCalls += 1;
    const action = search.data.action;
    if (action?.query) searchQueries.push(action.query);
    if (action?.queries) searchQueries.push(...action.queries);
    for (const source of action?.sources ?? []) if (source.url) consultedSources.push(source.url);
  }

  for (const raw of consultedSources) {
    const url = cleanUrl(raw);
    if (url && !citations.has(url)) citations.set(url, { url, title: null, inline: false });
  }

  return {
    text: texts.join("\n\n").trim(),
    citations: [...citations.values()],
    searchQueries: [...new Set(searchQueries)],
    usage: {
      inputTokens: response.usage?.input_tokens ?? null,
      outputTokens: response.usage?.output_tokens ?? null,
      toolCalls,
    },
  };
}

function safeJson(payload: string): unknown {
  try {
    return JSON.parse(payload);
  } catch {
    return null;
  }
}
