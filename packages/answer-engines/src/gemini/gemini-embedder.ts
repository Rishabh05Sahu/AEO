import { z } from "zod";
import { unitVector, type TextEmbedder } from "../embeddings/types";
import { AnswerEngineError } from "../errors";
import { classifyGeminiError } from "./classify-error";

const API_BASE = "https://generativelanguage.googleapis.com/v1beta/models";
const REQUEST_TIMEOUT_MS = 60_000;
/** batchEmbedContents accepts up to 100 texts per request. */
const BATCH_SIZE = 100;

const batchResponseSchema = z.object({ embeddings: z.array(z.object({ values: z.array(z.number()) })) });

export interface GeminiEmbedderOptions {
  apiKey: string;
  model: string;
  dimensions: number;
}

/** Gemini embeddings with the CLUSTERING task type (verified live: gemini-embedding-001, 768 dims). */
export class GeminiEmbedder implements TextEmbedder {
  readonly engine = "gemini";

  constructor(private readonly options: GeminiEmbedderOptions) {}

  get model(): string {
    return this.options.model;
  }

  get dimensions(): number {
    return this.options.dimensions;
  }

  async embed(texts: string[], signal?: AbortSignal): Promise<number[][]> {
    const vectors: number[][] = [];
    for (let start = 0; start < texts.length; start += BATCH_SIZE) {
      vectors.push(...(await this.embedBatch(texts.slice(start, start + BATCH_SIZE), signal)));
    }
    return vectors;
  }

  private async embedBatch(texts: string[], signal?: AbortSignal): Promise<number[][]> {
    const { apiKey, model, dimensions } = this.options;
    const requests = texts.map((text) => ({
      model: `models/${model}`,
      content: { parts: [{ text }] },
      taskType: "CLUSTERING",
      outputDimensionality: dimensions,
    }));
    let response: Response;
    try {
      response = await fetch(`${API_BASE}/${encodeURIComponent(model)}:batchEmbedContents`, {
        method: "POST",
        headers: { "x-goog-api-key": apiKey, "content-type": "application/json" },
        body: JSON.stringify({ requests }),
        signal: signal ?? AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      throw new AnswerEngineError("unavailable", `Gemini embedding request failed: ${reason}`);
    }
    const payload = await response.text();
    if (!response.ok) throw classifyGeminiError(response.status, payload);

    let json: unknown = null;
    try {
      json = JSON.parse(payload);
    } catch {
      // Reported below.
    }
    const parsed = batchResponseSchema.safeParse(json);
    if (!parsed.success || parsed.data.embeddings.length !== texts.length) {
      throw new AnswerEngineError("invalid_response", "Unexpected Gemini embedding response");
    }
    return parsed.data.embeddings.map((embedding) => {
      if (embedding.values.length !== dimensions) {
        throw new AnswerEngineError("invalid_response", "Gemini returned an embedding of the wrong size");
      }
      return unitVector(embedding.values);
    });
  }
}
