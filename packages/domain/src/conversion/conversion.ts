import type { EngineVisibility } from "../visibility/engine-metrics";
import type { ResultRow } from "../results/results";

/**
 * CNV-01: one funnel from AI visibility to money, per assistant. Pure; the service loads
 * visibility (answers we collected) and results (visits, leads, orders from the client's site
 * and store). The two halves are measured differently and are shown side by side, never
 * multiplied into a modelled number.
 */
export const CONVERSION_VERSION = "conversion-v1";

/** Answer-engine ids (how we collect answers) to the assistant name visitors arrive from. */
const ENGINE_ASSISTANT: Record<string, string> = {
  openai: "ChatGPT",
  gemini: "Gemini",
  perplexity: "Perplexity",
  anthropic: "Claude",
  claude: "Claude",
  copilot: "Copilot",
};

export interface AssistantFunnel {
  assistant: string;
  /** Answers we collected from this assistant's engine and how often the brand was in them. */
  answers: number;
  mentionRate: number | null;
  averagePosition: number | null;
  /** Organic traffic and outcomes from the assistant (its own row in Results). */
  visits: number;
  leads: number;
  qualified: number;
  won: number;
  orders: number;
  revenue: Record<string, bigint>;
  /** Ads shown inside the assistant, kept apart (channel rules v2). */
  adVisits: number;
  adLeads: number;
  adOrders: number;
  adRevenue: Record<string, bigint>;
  /** Visit to lead or order, when there are visits. */
  conversionRate: number | null;
}

export interface ConversionFunnel {
  assistants: AssistantFunnel[];
  totals: {
    answers: number;
    mentionRate: number | null;
    visits: number;
    leads: number;
    qualified: number;
    won: number;
    orders: number;
    revenue: Record<string, bigint>;
    conversionRate: number | null;
  };
}

const addMoney = (into: Record<string, bigint>, from: Record<string, bigint>) => {
  for (const [currency, micros] of Object.entries(from)) into[currency] = (into[currency] ?? 0n) + micros;
};

export function buildConversion(input: { engines: EngineVisibility[]; results: ResultRow[] }): ConversionFunnel {
  const byAssistant = new Map<string, AssistantFunnel>();
  const get = (assistant: string) => {
    let f = byAssistant.get(assistant);
    if (!f) {
      f = {
        assistant,
        answers: 0,
        mentionRate: null,
        averagePosition: null,
        visits: 0,
        leads: 0,
        qualified: 0,
        won: 0,
        orders: 0,
        revenue: {},
        adVisits: 0,
        adLeads: 0,
        adOrders: 0,
        adRevenue: {},
        conversionRate: null,
      };
      byAssistant.set(assistant, f);
    }
    return f;
  };
  // Mention rate per assistant, weighted by answers when one assistant has several collection methods.
  const mentioned = new Map<string, number>();
  for (const e of input.engines) {
    const f = get(ENGINE_ASSISTANT[e.engine] ?? e.engine);
    f.answers += e.answers;
    mentioned.set(f.assistant, (mentioned.get(f.assistant) ?? 0) + e.brandMentionRate * e.answers);
    if (e.brandAveragePosition !== null)
      f.averagePosition =
        f.averagePosition === null ? e.brandAveragePosition : Math.min(f.averagePosition, e.brandAveragePosition);
  }
  for (const f of byAssistant.values())
    f.mentionRate = f.answers > 0 ? (mentioned.get(f.assistant) ?? 0) / f.answers : null;

  for (const r of input.results) {
    if (r.group !== "ai") continue;
    const ad = r.label.endsWith(" Ads");
    const f = get(ad ? r.label.slice(0, -4) : r.label);
    if (ad) {
      f.adVisits += r.visits;
      f.adLeads += r.leads;
      f.adOrders += r.orders;
      addMoney(f.adRevenue, r.revenue);
    } else {
      f.visits += r.visits;
      f.leads += r.leads;
      f.orders += r.orders;
      addMoney(f.revenue, r.revenue);
    }
    f.qualified += r.qualified;
    f.won += r.won;
  }

  const totals: ConversionFunnel["totals"] = {
    answers: 0,
    mentionRate: null,
    visits: 0,
    leads: 0,
    qualified: 0,
    won: 0,
    orders: 0,
    revenue: {},
    conversionRate: null,
  };
  let mentionedAnswers = 0;
  for (const f of byAssistant.values()) {
    const visits = f.visits + f.adVisits;
    const conversions = f.leads + f.adLeads + f.orders + f.adOrders;
    f.conversionRate = visits > 0 ? Math.min(1, conversions / visits) : null;
    totals.answers += f.answers;
    mentionedAnswers += (f.mentionRate ?? 0) * f.answers;
    totals.visits += visits;
    totals.leads += f.leads + f.adLeads;
    totals.qualified += f.qualified;
    totals.won += f.won;
    totals.orders += f.orders + f.adOrders;
    addMoney(totals.revenue, f.revenue);
    addMoney(totals.revenue, f.adRevenue);
  }
  totals.mentionRate = totals.answers > 0 ? mentionedAnswers / totals.answers : null;
  totals.conversionRate = totals.visits > 0 ? Math.min(1, (totals.leads + totals.orders) / totals.visits) : null;

  const assistants = [...byAssistant.values()].sort(
    (a, b) =>
      b.orders + b.adOrders - (a.orders + a.adOrders) ||
      b.leads + b.adLeads - (a.leads + a.adLeads) ||
      b.visits + b.adVisits - (a.visits + a.adVisits) ||
      b.answers - a.answers,
  );
  return { assistants, totals };
}
