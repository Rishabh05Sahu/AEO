import { AI_CRAWLERS, type AiCrawler } from "../crawler-access/ai-crawlers";

/** AI assistants whose referrer identifies a visit they sent. Reviewed 2026-12-01. */
export const AI_REFERRERS: readonly { source: string; hosts: string[] }[] = [
  { source: "ChatGPT", hosts: ["chatgpt.com", "chat.openai.com"] },
  { source: "Perplexity", hosts: ["perplexity.ai"] },
  { source: "Gemini", hosts: ["gemini.google.com", "bard.google.com"] },
  { source: "Copilot", hosts: ["copilot.microsoft.com"] },
  { source: "Claude", hosts: ["claude.ai"] },
  { source: "Meta AI", hosts: ["meta.ai"] },
  { source: "DeepSeek", hosts: ["chat.deepseek.com"] },
  { source: "Grok", hosts: ["grok.com"] },
  { source: "You.com", hosts: ["you.com"] },
  { source: "Poe", hosts: ["poe.com"] },
];

// Longest token first, so "Perplexity-User" is not taken for another crawler's substring match.
const BY_LENGTH = [...AI_CRAWLERS].sort((a, b) => b.token.length - a.token.length);
const GENERIC_BOT = /bot|crawler|spider|crawl|slurp|headless|python-requests|curl|wget/i;

/** The AI crawler a user agent claims to be (token match, case-insensitive), if any. */
export function crawlerFor(userAgent: string): AiCrawler | null {
  const ua = userAgent.toLowerCase();
  return BY_LENGTH.find((c) => ua.includes(c.token.toLowerCase())) ?? null;
}

/**
 * The AI assistant that sent a human visit, from the referrer host (exact or subdomain).
 * Requests from bots never count as referrals.
 */
export function aiReferralSource(referrer: string | null, userAgent: string): string | null {
  if (!referrer || GENERIC_BOT.test(userAgent) || crawlerFor(userAgent)) return null;
  let host: string;
  try {
    host = new URL(referrer).hostname.toLowerCase();
  } catch {
    return null;
  }
  return aiSourceForHost(host);
}

/** The AI assistant a hostname belongs to (exact or subdomain), e.g. "chatgpt.com" → "ChatGPT". */
export function aiSourceForHost(hostname: string): string | null {
  const host = hostname.toLowerCase();
  return AI_REFERRERS.find((r) => r.hosts.some((h) => host === h || host.endsWith(`.${h}`)))?.source ?? null;
}
