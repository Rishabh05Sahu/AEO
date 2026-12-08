import type { ContentBlock } from "@acknowleg/answer-engines";

/**
 * The small Markdown subset Content Studio writes and accepts: headings, paragraphs, bullet and
 * numbered lists, quotes, **bold**, *italic*, `code` and [links](https://…). Everything else is
 * text. HTML in the source is always escaped, so the preview and the published page carry no
 * markup the author did not write through this subset.
 */
export type MdNode =
  | { type: "heading"; level: number; text: string }
  | { type: "paragraph"; text: string }
  | { type: "list"; ordered: boolean; items: string[] }
  | { type: "quote"; text: string };

const HEADING = /^(#{1,6})\s+(.*)$/;
const BULLET = /^\s*[-*+]\s+(.*)$/;
const NUMBERED = /^\s*\d{1,3}[.)]\s+(.*)$/;

export function parseMarkdown(source: string): MdNode[] {
  const nodes: MdNode[] = [];
  let paragraph: string[] = [];
  const flush = () => {
    if (paragraph.length) nodes.push({ type: "paragraph", text: paragraph.join(" ") });
    paragraph = [];
  };
  for (const raw of source.replace(/\r\n?/g, "\n").split("\n")) {
    const line = raw.trim();
    const heading = HEADING.exec(line);
    const bullet = BULLET.exec(raw);
    const numbered = NUMBERED.exec(raw);
    const last = nodes.at(-1);
    if (!line) flush();
    else if (heading) {
      flush();
      nodes.push({ type: "heading", level: heading[1]!.length, text: heading[2]!.trim() });
    } else if (bullet || numbered) {
      flush();
      const ordered = !bullet;
      const item = (bullet ?? numbered)![1]!.trim();
      if (last?.type === "list" && last.ordered === ordered) last.items.push(item);
      else nodes.push({ type: "list", ordered, items: [item] });
    } else if (line.startsWith(">")) {
      flush();
      nodes.push({ type: "quote", text: line.replace(/^>\s?/, "") });
    } else paragraph.push(line);
  }
  flush();
  return nodes;
}

const escapeHtml = (text: string) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Inline formatting on already-escaped text. Only http(s) links become anchors. */
function inline(text: string): string {
  return escapeHtml(text)
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/(^|[^*])\*([^*\s][^*]*)\*/g, "$1<em>$2</em>")
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2">$1</a>');
}

export function markdownToHtml(source: string): string {
  return parseMarkdown(source)
    .map((node) => {
      switch (node.type) {
        case "heading":
          return `<h${node.level}>${inline(node.text)}</h${node.level}>`;
        case "paragraph":
          return `<p>${inline(node.text)}</p>`;
        case "quote":
          return `<blockquote><p>${inline(node.text)}</p></blockquote>`;
        case "list": {
          const tag = node.ordered ? "ol" : "ul";
          return `<${tag}>${node.items.map((item) => `<li>${inline(item)}</li>`).join("")}</${tag}>`;
        }
      }
    })
    .join("\n");
}

/** Plain text of a Markdown line or fragment (formatting and link targets removed). */
export const plainText = (text: string) =>
  text
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/[*`]/g, "")
    .trim();

/** A generated draft as Markdown. Consecutive li blocks form one list. */
export function blocksToMarkdown(blocks: ContentBlock[]): string {
  const lines: string[] = [];
  blocks.forEach((block, index) => {
    const text = block.text.replace(/\s+/g, " ").trim();
    if (block.type === "li") {
      lines.push(`- ${text}`);
      if (blocks[index + 1]?.type !== "li") lines.push("");
      return;
    }
    lines.push(block.type === "h2" ? `## ${text}` : block.type === "h3" ? `### ${text}` : text, "");
  });
  return lines.join("\n").trim() + "\n";
}
