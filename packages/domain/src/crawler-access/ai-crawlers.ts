/**
 * Robots.txt product tokens used by AI-related crawlers and control tokens.
 * Sources: each operator's published crawler documentation. Review periodically;
 * operators add and rename agents. Last reviewed: 2026-11-30.
 */
export type CrawlerPurpose = "training" | "search" | "user_request" | "search_engine";

export interface AiCrawler {
  token: string;
  operator: string;
  purpose: CrawlerPurpose;
}

export const AI_CRAWLERS_REVIEWED_ON = "2026-11-30";

export const AI_CRAWLERS: readonly AiCrawler[] = [
  { token: "GPTBot", operator: "OpenAI", purpose: "training" },
  { token: "OAI-SearchBot", operator: "OpenAI", purpose: "search" },
  { token: "ChatGPT-User", operator: "OpenAI", purpose: "user_request" },
  { token: "ClaudeBot", operator: "Anthropic", purpose: "training" },
  { token: "Claude-SearchBot", operator: "Anthropic", purpose: "search" },
  { token: "Claude-User", operator: "Anthropic", purpose: "user_request" },
  { token: "PerplexityBot", operator: "Perplexity", purpose: "search" },
  { token: "Perplexity-User", operator: "Perplexity", purpose: "user_request" },
  { token: "Google-Extended", operator: "Google", purpose: "training" },
  { token: "Googlebot", operator: "Google", purpose: "search_engine" },
  { token: "Bingbot", operator: "Microsoft", purpose: "search_engine" },
  { token: "Applebot-Extended", operator: "Apple", purpose: "training" },
  { token: "Meta-ExternalAgent", operator: "Meta", purpose: "training" },
  { token: "Amazonbot", operator: "Amazon", purpose: "search" },
  { token: "CCBot", operator: "Common Crawl", purpose: "training" },
  { token: "Bytespider", operator: "ByteDance", purpose: "training" },
];
