/** Long answers are cut to bound cost; only segments from this part can be cited. */
export const MAX_ANALYZED_CHARS = 12_000;
const MAX_SEGMENTS = 200;
/** A piece that is only a list marker, optionally after a Markdown heading: "### 1.", "2)". */
const LIST_MARKER = /^(?:#{1,6}\s*)?\d{1,3}[.)]$/;

/** Whitespace and Markdown emphasis (**bold**, `code`, ~~strike~~) are formatting, not wording. */
export const squashText = (text: string) => text.replace(/[*`~]/g, "").replace(/\s+/g, " ").trim();

/**
 * Splits an answer into numbered evidence segments: lines (headings, bullets, paragraphs), then
 * sentences. The model cites segment numbers instead of quoting, so evidence is always the
 * answer's own text. Deterministic: the verifier re-runs it on the stored answer.
 */
export function segmentAnswer(text: string): string[] {
  const segments: string[] = [];
  for (const line of text.slice(0, MAX_ANALYZED_CHARS).split(/\n+/)) {
    const clean = squashText(line);
    if (!/[\p{L}\p{N}]/u.test(clean)) continue;
    const pieces = clean.split(/(?<=[.!?])\s+(?=[\p{Lu}\p{N}"“(])/u);
    // A list marker on its own ("### 1.", "2)") belongs to what follows it ("### 1. Acme"),
    // while a sentence ending in a number ("It costs $59.") still ends there.
    for (let i = 0; i < pieces.length; i++) {
      let sentence = pieces[i]!;
      while (LIST_MARKER.test(sentence) && i + 1 < pieces.length) sentence = `${sentence} ${pieces[++i]}`;
      if (segments.length >= MAX_SEGMENTS) return segments;
      if (/[\p{L}\p{N}]/u.test(sentence)) segments.push(sentence);
    }
  }
  return segments;
}
