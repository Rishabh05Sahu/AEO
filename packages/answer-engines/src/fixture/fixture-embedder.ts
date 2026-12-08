import { unitVector, type TextEmbedder } from "../embeddings/types";

const DIMENSIONS = 64;
const STOPWORDS = new Set("the a an for to of and or in on is are what which how best do i my with".split(" "));

/** Stable 32-bit FNV-1a hash. */
function hash(text: string): number {
  let value = 0x811c9dc5;
  for (const char of text) {
    value ^= char.codePointAt(0)!;
    value = Math.imul(value, 0x01000193) >>> 0;
  }
  return value;
}

/**
 * Deterministic bag-of-words embedder for tests and labelled demos: texts that share words get
 * similar vectors. Synthetic; it says nothing about meaning beyond shared words.
 */
export class FixtureEmbedder implements TextEmbedder {
  readonly engine = "fixture";
  readonly model = "fixture-bag-of-words";
  readonly dimensions = DIMENSIONS;

  embed(texts: string[]): Promise<number[][]> {
    return Promise.resolve(
      texts.map((text) => {
        const vector = new Array<number>(DIMENSIONS).fill(0);
        const words = text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
        for (const word of words) {
          if (!STOPWORDS.has(word)) vector[hash(word) % DIMENSIONS]! += 1;
        }
        return unitVector(vector);
      }),
    );
  }
}
