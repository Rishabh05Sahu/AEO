/** Readable text of an HTML page, one line per block, for change detection (pure). */

const MAX_LINE_LENGTH = 500;
const MAX_LINES = 3000;

/** Elements whose content is never readable page text, or is site chrome that changes for unrelated reasons. */
const DROPPED = ["script", "style", "noscript", "template", "svg", "iframe", "head", "nav", "footer"];
const BLOCK =
  /<\/?(?:p|div|section|article|main|aside|header|li|ul|ol|dl|dt|dd|tr|td|th|table|h[1-6]|br|hr|blockquote|pre|figcaption|button|summary|details|form|label|option)\b[^>]*>/gi;

const NAMED_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  ndash: "–",
  mdash: "—",
  hellip: "…",
  euro: "€",
  pound: "£",
  copy: "©",
  reg: "®",
  trade: "™",
};

export function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, code: string) => {
    if (code[0] === "#") {
      const value = code[1]?.toLowerCase() === "x" ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return Number.isFinite(value) && value > 0 && value <= 0x10ffff ? String.fromCodePoint(value) : match;
    }
    return NAMED_ENTITIES[code.toLowerCase()] ?? match;
  });
}

export interface PageText {
  title: string | null;
  lines: string[];
}

/**
 * Strips markup, scripts, styles and navigation/footer chrome; every block element starts a new
 * line; entities are decoded and whitespace collapsed. Only what a reader sees in the HTML source:
 * content rendered by JavaScript is not included.
 */
export function htmlToText(html: string): PageText {
  const titleMatch = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html);
  const title = titleMatch ? decodeEntities(titleMatch[1]!).replace(/\s+/g, " ").trim() || null : null;

  let body = html.replace(/<!--[\s\S]*?-->/g, " ");
  for (const tag of DROPPED) body = body.replace(new RegExp(`<${tag}\\b[\\s\\S]*?</${tag}\\s*>`, "gi"), "\n");
  body = body.replace(BLOCK, "\n").replace(/<[^>]+>/g, " ");

  const lines: string[] = [];
  for (const raw of decodeEntities(body).split("\n")) {
    const line = raw.replace(/\s+/g, " ").trim();
    if (!/[\p{L}\p{N}]/u.test(line)) continue;
    lines.push(line.length > MAX_LINE_LENGTH ? `${line.slice(0, MAX_LINE_LENGTH - 1)}…` : line);
    if (lines.length >= MAX_LINES) break;
  }
  return { title, lines };
}
