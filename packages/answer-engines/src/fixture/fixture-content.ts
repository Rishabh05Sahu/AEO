import { parseContent } from "../content/instruction";
import type { ContentBlock, ContentRequest, ContentWriter, ParsedContent } from "../content/types";
import type { RawAnswer } from "../types";

export type FixtureContentResponder = (request: ContentRequest) => { metaDescription: string; blocks: ContentBlock[] };

/** Synthetic draft: an intro, one section per outline heading or question quoting evidence, and an FAQ. */
const defaultResponder: FixtureContentResponder = (request) => {
  const headings = request.outline.length ? request.outline : request.targetQuestions;
  const blocks: ContentBlock[] = [
    {
      type: "p",
      text: `${request.title}: a synthetic draft for ${request.brandName} written from test data.`,
      cites: [],
    },
  ];
  headings.forEach((heading, index) => {
    const item = request.evidence[index % Math.max(request.evidence.length, 1)];
    blocks.push({ type: "h2", text: heading, cites: [] });
    blocks.push(
      item ? { type: "p", text: item.text, cites: [item.id] } : { type: "p", text: "No evidence yet.", cites: [] },
    );
  });
  blocks.push({ type: "h2", text: "Frequently asked questions", cites: [] });
  for (const question of request.targetQuestions) {
    blocks.push({ type: "h3", text: question, cites: [] });
    blocks.push({ type: "p", text: `See the sections above for ${request.brandName}.`, cites: [] });
  }
  return { metaDescription: `${request.title} by ${request.brandName}.`, blocks };
};

/** Deterministic writer for tests and labelled demos. Its output is synthetic. */
export class FixtureContentWriter implements ContentWriter {
  readonly engine = "fixture";
  readonly label = "Fixture (test data)";

  constructor(private readonly respond: FixtureContentResponder = defaultResponder) {}

  write(request: ContentRequest): Promise<RawAnswer> {
    return Promise.resolve({
      engine: this.engine,
      model: "fixture",
      collectionMethod: "fixture",
      providerResponseId: null,
      collectedAt: new Date(),
      payload: JSON.stringify(this.respond(request)),
    });
  }

  parse(raw: RawAnswer): ParsedContent {
    return { ...parseContent(raw.payload), usage: { inputTokens: null, outputTokens: null } };
  }
}
