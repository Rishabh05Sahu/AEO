/** Turns short texts into vectors for similarity grouping. Vectors are returned unit-length. */
export interface TextEmbedder {
  readonly engine: string;
  /** The embedding model; stored with every vector so mixed models are never compared. */
  readonly model: string;
  readonly dimensions: number;
  embed(texts: string[], signal?: AbortSignal): Promise<number[][]>;
}

/** Scales a vector to length 1, so cosine similarity is a dot product. */
export function unitVector(values: number[]): number[] {
  const length = Math.hypot(...values);
  return length === 0 ? values.map(() => 0) : values.map((value) => value / length);
}
