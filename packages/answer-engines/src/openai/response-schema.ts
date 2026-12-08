import { z } from "zod";

/**
 * The subset of the OpenAI Responses API object we rely on (verified against the official
 * docs on 2026-11-30: developers.openai.com/api/docs/guides/tools-web-search).
 * Unknown fields and output item types are tolerated so additive API changes do not break us.
 */
const urlCitation = z.object({
  type: z.literal("url_citation"),
  url: z.string(),
  title: z.string().nullish(),
});

const outputText = z.object({
  type: z.literal("output_text"),
  text: z.string(),
  annotations: z.array(z.looseObject({ type: z.string() })).default([]),
});

const messageItem = z.object({
  type: z.literal("message"),
  content: z.array(z.looseObject({ type: z.string() })),
});

const webSearchCallItem = z.object({
  type: z.literal("web_search_call"),
  status: z.string().optional(),
  action: z
    .looseObject({
      type: z.string(),
      query: z.string().nullish(),
      queries: z.array(z.string()).nullish(),
      sources: z.array(z.looseObject({ url: z.string().optional() })).nullish(),
    })
    .nullish(),
});

export const responsesApiSchema = z.object({
  id: z.string(),
  model: z.string(),
  status: z.string(),
  output: z.array(z.looseObject({ type: z.string() })),
  usage: z.object({ input_tokens: z.number().int(), output_tokens: z.number().int() }).loose().nullish(),
});

export const openAiErrorSchema = z.object({
  error: z.object({
    message: z.string(),
    type: z.string().nullish(),
    code: z.string().nullish(),
  }),
});

export { messageItem, outputText, urlCitation, webSearchCallItem };
