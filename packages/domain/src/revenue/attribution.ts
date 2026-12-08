/**
 * DIF-02 attribution model. For each CRM lead, looks at the tracked visits of the same person in
 * the lookback window before the lead was created:
 * - direct: the converting visit (the last one before the lead) came from an AI assistant;
 * - assisted: an earlier visit in the window came from an AI assistant, the converting one did not;
 * - influenced: no AI visit was tracked, but the lead said an AI assistant sent them.
 * The classes are never added together into one number.
 */
export const ATTRIBUTION_MODEL = "ai-touch-v1";
export const ATTRIBUTION_CLASSES = ["direct", "assisted", "influenced"] as const;
export type AttributionClass = (typeof ATTRIBUTION_CLASSES)[number];

/** CRM creation times lag the form submission; visits up to an hour after still count. */
export const LEAD_GRACE_MS = 60 * 60 * 1000;

export interface VisitForAttribution {
  id: string;
  startedAt: Date;
  channel: string;
  aiEngine: string | null;
  landingPath: string;
}

export interface Fact {
  class: AttributionClass;
  aiEngine: string | null;
  sessionId: string | null;
  landingPath: string | null;
  evidence: string;
}

const SELF_REPORTED: [RegExp, string | null][] = [
  [/chat ?gpt|openai|\bgpt\b/i, "ChatGPT"],
  [/perplexity/i, "Perplexity"],
  [/gemini|\bbard\b/i, "Gemini"],
  [/copilot/i, "Copilot"],
  [/claude/i, "Claude"],
  [/deepseek/i, "DeepSeek"],
  [/\bgrok\b/i, "Grok"],
  [/\bai (assistant|chat|chatbot|search|tool|referrals?)\b|\bllm\b|\bchatbot\b/i, null],
];

/** The AI assistant a "how did you hear about us" answer names, if it names one. */
export function selfReportedAi(answer: string | null): { engine: string | null } | null {
  if (!answer) return null;
  const hit = SELF_REPORTED.find(([pattern]) => pattern.test(answer));
  return hit ? { engine: hit[1] } : null;
}

const day = (d: Date) => d.toISOString().slice(0, 10);

export function attribute(
  lead: { createdAt: Date; selfReported: string | null },
  visits: VisitForAttribution[],
  lookbackDays: number,
): Fact | null {
  const from = lead.createdAt.getTime() - lookbackDays * 86_400_000;
  const until = lead.createdAt.getTime() + LEAD_GRACE_MS;
  const inWindow = visits
    .filter((v) => v.startedAt.getTime() >= from && v.startedAt.getTime() <= until)
    .sort((a, b) => a.startedAt.getTime() - b.startedAt.getTime());
  const converting = inWindow.at(-1);
  if (converting?.channel === "ai") {
    return {
      class: "direct",
      aiEngine: converting.aiEngine,
      sessionId: converting.id,
      landingPath: converting.landingPath,
      evidence: `Converting visit on ${day(converting.startedAt)} came from ${converting.aiEngine ?? "an AI assistant"} (landing ${converting.landingPath})`,
    };
  }
  const assist = inWindow.filter((v) => v.channel === "ai").at(-1);
  if (assist && converting) {
    return {
      class: "assisted",
      aiEngine: assist.aiEngine,
      sessionId: assist.id,
      landingPath: assist.landingPath,
      evidence: `Visit on ${day(assist.startedAt)} came from ${assist.aiEngine ?? "an AI assistant"}; the converting visit on ${day(converting.startedAt)} came from ${converting.channel}`,
    };
  }
  const reported = selfReportedAi(lead.selfReported);
  if (reported) {
    return {
      class: "influenced",
      aiEngine: reported.engine,
      sessionId: null,
      landingPath: null,
      evidence: `No AI-referred visit tracked; the CRM records “${lead.selfReported!.slice(0, 120)}”`,
    };
  }
  return null;
}
