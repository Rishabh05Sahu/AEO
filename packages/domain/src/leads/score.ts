/**
 * CNV-03 lead score (rules lead-score-v1): 0-100 from evidence already on the lead, with the
 * reason for every point so sales sees why. Computed on read; nothing is stored or sent anywhere.
 * Not a prediction: it ranks today's list so the most qualified people are called first.
 */
export const LEAD_SCORE_VERSION = "lead-score-v1";

export type LeadTemperature = "hot" | "warm" | "cold";

export interface ScoredLead {
  score: number;
  temperature: LeadTemperature;
  reasons: string[];
}

/** Common free mailbox domains: an address there says nothing about a company. */
const FREE_MAIL = new Set([
  "gmail.com",
  "googlemail.com",
  "yahoo.com",
  "yahoo.co.in",
  "hotmail.com",
  "outlook.com",
  "live.com",
  "icloud.com",
  "me.com",
  "aol.com",
  "proton.me",
  "protonmail.com",
  "rediffmail.com",
  "gmx.com",
  "zoho.com",
  "yandex.com",
  "mail.com",
]);

const HIGH_INTENT = /(pricing|price|plans?|demo|trial|quote|buy|checkout|contact|book|talk-to-sales|sales)/i;

export interface ScoreInput {
  email: string;
  company: string | null;
  phone: string | null;
  message: string | null;
  formName: string | null;
  pageUrl: string;
  aiTouch: string;
  aiEngine: string | null;
  status: string;
}

export function scoreLead(lead: ScoreInput): ScoredLead {
  if (lead.status === "spam") return { score: 0, temperature: "cold", reasons: ["Marked as spam"] };
  const reasons: string[] = [];
  let score = 0;
  const add = (points: number, reason: string) => {
    score += points;
    reasons.push(`+${points} ${reason}`);
  };

  if (lead.aiTouch === "direct") add(30, `came straight from ${lead.aiEngine ?? "an AI assistant"}`);
  else if (lead.aiTouch === "assisted") add(15, "visited from an AI assistant earlier");

  const domain = lead.email.split("@")[1]?.toLowerCase() ?? "";
  if (domain && !FREE_MAIL.has(domain)) add(20, `work email (${domain})`);
  if (lead.company?.trim()) add(10, "gave a company name");
  if (lead.phone?.trim()) add(10, "gave a phone number");
  if ((lead.message?.trim().length ?? 0) >= 30) add(10, "wrote a detailed message");

  let path = "";
  try {
    path = new URL(lead.pageUrl).pathname;
  } catch {
    // Unparseable page URLs earn no intent points.
  }
  if (HIGH_INTENT.test(path) || HIGH_INTENT.test(lead.formName ?? ""))
    add(20, "asked from a pricing, demo or contact page or form");

  score = Math.min(100, score);
  const temperature: LeadTemperature = score >= 60 ? "hot" : score >= 30 ? "warm" : "cold";
  return { score, temperature, reasons };
}
