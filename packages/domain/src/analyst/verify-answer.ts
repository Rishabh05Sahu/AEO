import type { Composition, ToolResult } from "@acknowleg/answer-engines";
import { numbersIn } from "../competitors/battlecards/verify-battlecard";

const URL_PATTERN = /\b(?:https?:\/\/|www\.)\S+/gi;
const MAX_LIMITATIONS = 1000;
/** "(T1)" or "(T1, T3)" written into the text; citations are shown from the cites list instead. */
const CITE_MARKER = /\s*\((?:T\d+(?:,\s*)?)+\)/g;

export interface VerifiedAnswer {
  paragraphs: { text: string; cites: string[] }[];
  actions: { title: string; cites: string[] }[];
  limitations: string;
  dropped: { uncited: number; unsupportedNumber: number; linksRemoved: number };
}

/**
 * AGT-02: keeps only statements grounded in tool results. Each paragraph and action must cite at
 * least one existing result, and every number in it must appear in what it cites. Links are
 * removed everywhere: the model must not pass on URLs found in third-party text.
 */
export function verifyAnswer(composition: Composition, results: ToolResult[]): VerifiedAnswer {
  const byId = new Map(results.map((r) => [r.id, r]));
  const dropped = { uncited: 0, unsupportedNumber: 0, linksRemoved: 0 };
  const strip = (text: string) =>
    text.replace(CITE_MARKER, "").replace(URL_PATTERN, () => {
      dropped.linksRemoved += 1;
      return "[link removed]";
    });

  const keep = <T extends { cites: string[] }>(item: T, text: string): (T & { cites: string[] }) | null => {
    const cites = [...new Set(item.cites)].filter((c) => byId.has(c));
    if (cites.length === 0) {
      dropped.uncited += 1;
      return null;
    }
    const supported = new Set(cites.flatMap((c) => byId.get(c)!.facts.flatMap(numbersIn)));
    if (numbersIn(text).some((n) => !supported.has(n))) {
      dropped.unsupportedNumber += 1;
      return null;
    }
    return { ...item, cites };
  };

  const paragraphs = composition.paragraphs.flatMap((p) => {
    const text = strip(p.text);
    const kept = keep({ ...p, text }, text);
    return kept ? [kept] : [];
  });
  const actions = composition.actions.flatMap((a) => {
    const title = strip(a.title);
    const kept = keep({ ...a, title }, title);
    return kept ? [kept] : [];
  });
  return { paragraphs, actions, limitations: strip(composition.limitations).slice(0, MAX_LIMITATIONS), dropped };
}
