import type { ContentType } from "@acknowleg/answer-engines";
import { parseMarkdown, plainText } from "./markdown";

/** Bump when a check or weight changes; stored with every score. */
export const CONTENT_SCORE_VERSION = "content-score-v1";

export interface ScoreCheck {
  id: string;
  label: string;
  passed: boolean;
  weight: number;
  /** What was measured, or what to do. */
  detail: string;
}

export interface ContentScore {
  version: string;
  /** 0-100: the weighted share of passed checks. */
  score: number;
  checks: ScoreCheck[];
}

export interface ScoreInput {
  body: string;
  metaDescription: string;
  type: ContentType;
  questions: string[];
  brandDomain: string;
  flagCount: number;
}

const MIN_WORDS: Record<ContentType, number> = { article: 600, comparison: 600, landing: 300, faq: 250 };
const STOP = new Set(
  "a an and are as at be best by can do does for from how i in is it of on or the to vs what when which who why with you your".split(
    " ",
  ),
);
const words = (text: string) => text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
const significant = (text: string) => [...new Set(words(text).filter((w) => !STOP.has(w) && w.length > 1))];

/**
 * CNT-23..33 (rule-based subset): structure that answer engines can quote, coverage of the target
 * questions, length, metadata, internal links and supported facts. Every check says what it
 * measured; nothing here is a prediction of ranking or citations.
 */
export function scoreContent(input: ScoreInput): ContentScore {
  const nodes = parseMarkdown(input.body);
  const text = nodes.map((n) => (n.type === "list" ? n.items.join(" ") : n.text)).join(" ");
  const wordCount = words(plainText(text)).length;
  const h2 = nodes.filter((n) => n.type === "heading" && n.level === 2);
  const questionHeadings = nodes.filter((n) => n.type === "heading" && n.level === 3).length;
  const firstParagraph = nodes.find((n) => n.type === "paragraph");
  const openingWords = firstParagraph?.type === "paragraph" ? words(firstParagraph.text).length : 0;
  const faqIndex = nodes.findIndex((n) => n.type === "heading" && /faq|frequently asked/i.test(n.text));
  const faqQuestions =
    faqIndex < 0 ? 0 : nodes.slice(faqIndex + 1).filter((n) => n.type === "heading" && n.level >= 3).length;
  const bodyWords = new Set(words(text));
  const covered = input.questions.filter((q) => {
    const terms = significant(q);
    return terms.length === 0 || terms.filter((t) => bodyWords.has(t)).length / terms.length >= 0.6;
  });
  const domain = input.brandDomain.toLowerCase();
  const internalLinks = [...input.body.matchAll(/\]\((https?:\/\/[^\s)]+)\)/g)].filter((m) => {
    try {
      const host = new URL(m[1]!).hostname.toLowerCase();
      return host === domain || host.endsWith(`.${domain}`);
    } catch {
      return false;
    }
  }).length;
  const meta = input.metaDescription.trim().length;
  const minWords = MIN_WORDS[input.type];

  const checks: ScoreCheck[] = [
    {
      id: "answer_first",
      label: "Opens with a direct answer",
      weight: 15,
      passed: openingWords >= 20 && openingWords <= 90,
      detail: `Opening paragraph: ${openingWords} words (aim for 20–90).`,
    },
    {
      id: "headings",
      label: "Descriptive sections",
      weight: 10,
      // An FAQ page is organized by its questions (H3), not by H2 sections.
      passed: input.type === "faq" ? questionHeadings >= 3 : h2.length >= 3,
      detail:
        input.type === "faq"
          ? `${questionHeadings} question headings (aim for 3+).`
          : `${h2.length} H2 sections (aim for 3+).`,
    },
    {
      id: "faq",
      label: "FAQ section",
      weight: 10,
      passed: faqQuestions >= 3,
      detail: faqIndex < 0 ? "No FAQ heading." : `${faqQuestions} questions under the FAQ heading (aim for 3+).`,
    },
    {
      id: "coverage",
      label: "Answers the target questions",
      weight: 25,
      passed: input.questions.length === 0 || covered.length === input.questions.length,
      detail: input.questions.length
        ? `${covered.length} of ${input.questions.length} target questions covered (60% of their key words present).`
        : "No target questions in the brief.",
    },
    {
      id: "length",
      label: "Enough depth",
      weight: 10,
      passed: wordCount >= minWords,
      detail: `${wordCount} words (aim for ${minWords}+ for this type).`,
    },
    {
      id: "meta",
      label: "Meta description",
      weight: 10,
      passed: meta >= 50 && meta <= 160,
      detail: `${meta} characters (aim for 50–160).`,
    },
    {
      id: "internal_links",
      label: "Links to your site",
      weight: 5,
      passed: internalLinks >= 1,
      detail: `${internalLinks} links to ${input.brandDomain}.`,
    },
    {
      id: "facts",
      label: "Numbers backed by evidence",
      weight: 15,
      passed: input.flagCount === 0,
      detail: input.flagCount
        ? `${input.flagCount} statements with numbers not found in your claims or evidence.`
        : "Every number appears in the evidence.",
    },
  ];
  const total = checks.reduce((sum, c) => sum + c.weight, 0);
  const earned = checks.filter((c) => c.passed).reduce((sum, c) => sum + c.weight, 0);
  return { version: CONTENT_SCORE_VERSION, score: Math.round((earned / total) * 100), checks };
}
