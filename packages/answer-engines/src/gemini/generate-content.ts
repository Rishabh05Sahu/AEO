import { AnswerEngineError } from "../errors";
import type { CollectionMethod, RawAnswer } from "../types";
import { classifyGeminiError } from "./classify-error";
import { generateContentSchema } from "./response-schema";

const API_BASE = "https://generativelanguage.googleapis.com/v1beta/models";
const REQUEST_TIMEOUT_MS = 120_000;

export interface GenerateContentCall {
  apiKey: string;
  model: string;
  body: Record<string, unknown>;
  engine: string;
  collectionMethod: CollectionMethod;
  signal?: AbortSignal;
}

/** One generateContent request. Returns the untouched payload; errors are classified. */
export async function callGenerateContent(call: GenerateContentCall): Promise<RawAnswer> {
  const url = `${API_BASE}/${encodeURIComponent(call.model)}:generateContent`;
  let response: Response;
  try {
    response = await fetch(url, {
      method: "POST",
      headers: { "x-goog-api-key": call.apiKey, "content-type": "application/json" },
      body: JSON.stringify(call.body),
      signal: call.signal ?? AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new AnswerEngineError("unavailable", `Gemini request failed: ${reason}`);
  }

  const payload = await response.text();
  if (!response.ok) throw classifyGeminiError(response.status, payload);

  let json: unknown = null;
  try {
    json = JSON.parse(payload);
  } catch {
    // Reported as an invalid response below.
  }
  const meta = generateContentSchema.safeParse(json);
  if (!meta.success) throw new AnswerEngineError("invalid_response", "Unexpected Gemini response shape");
  return {
    engine: call.engine,
    model: meta.data.modelVersion ?? call.model,
    collectionMethod: call.collectionMethod,
    providerResponseId: meta.data.responseId ?? null,
    collectedAt: new Date(),
    payload,
  };
}
