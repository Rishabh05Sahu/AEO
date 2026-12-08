import { z } from "zod";

/**
 * The subset of the Gemini API generateContent response we rely on, verified against a real
 * response on 2026-11-30 (fixture: __fixtures__/real-generate-content-response.json).
 */
export const generateContentSchema = z.object({
  candidates: z
    .array(
      z.object({
        finishReason: z.string().optional(),
        content: z
          .object({
            parts: z
              .array(z.object({ text: z.string().optional(), thought: z.boolean().optional() }).loose())
              .default([]),
          })
          .optional(),
      }),
    )
    .default([]),
  usageMetadata: z
    .object({
      promptTokenCount: z.number().int().optional(),
      candidatesTokenCount: z.number().int().optional(),
      thoughtsTokenCount: z.number().int().optional(),
    })
    .loose()
    .optional(),
  modelVersion: z.string().optional(),
  responseId: z.string().optional(),
});

export const googleErrorSchema = z.object({
  error: z.object({
    code: z.number().int().optional(),
    message: z.string(),
    status: z.string().optional(),
    details: z.array(z.object({ reason: z.string().optional() }).loose()).optional(),
  }),
});
