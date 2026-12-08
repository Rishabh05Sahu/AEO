/** Published crawler IP ranges (Google-style JSON: { prefixes: [{ ipv4Prefix | ipv6Prefix }] }) and CIDR matching (pure). */

/** Operators' published range files per crawler token. Verified reachable 2026-12-01. */
export const RANGE_SOURCES: Readonly<Record<string, string>> = {
  GPTBot: "https://openai.com/gptbot.json",
  "OAI-SearchBot": "https://openai.com/searchbot.json",
  "ChatGPT-User": "https://openai.com/chatgpt-user.json",
  Googlebot: "https://developers.google.com/static/search/apis/ipranges/googlebot.json",
  PerplexityBot: "https://www.perplexity.ai/perplexitybot.json",
  "Perplexity-User": "https://www.perplexity.ai/perplexity-user.json",
  Bingbot: "https://www.bing.com/toolbox/bingbot.json",
};

export interface Cidr {
  version: 4 | 6;
  base: bigint;
  bits: number;
}

function ipv4ToBigInt(ip: string): bigint | null {
  const parts = ip.split(".");
  if (parts.length !== 4 || parts.some((p) => !/^\d{1,3}$/.test(p) || Number(p) > 255)) return null;
  return parts.reduce((acc, p) => (acc << 8n) + BigInt(Number(p)), 0n);
}

function ipv6ToBigInt(ip: string): bigint | null {
  const [head, tail, extra] = ip.toLowerCase().split("::");
  if (extra !== undefined) return null;
  const left = head ? head.split(":") : [];
  const right = tail !== undefined && tail !== "" ? tail.split(":") : [];
  const missing = tail === undefined ? 0 : 8 - left.length - right.length;
  const groups = [...left, ...Array<string>(missing).fill("0"), ...right];
  if (groups.length !== 8 || groups.some((g) => !/^[0-9a-f]{1,4}$/.test(g))) return null;
  return groups.reduce((acc, g) => (acc << 16n) + BigInt(parseInt(g, 16)), 0n);
}

export function parseIp(ip: string): { version: 4 | 6; value: bigint } | null {
  const v4 = ipv4ToBigInt(ip);
  if (v4 !== null) return { version: 4, value: v4 };
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip);
  if (mapped) return parseIp(mapped[1]!);
  const v6 = ipv6ToBigInt(ip);
  return v6 === null ? null : { version: 6, value: v6 };
}

export function parseCidr(cidr: string): Cidr | null {
  const [address, bitsText] = cidr.split("/");
  const ip = address ? parseIp(address) : null;
  const bits = Number(bitsText);
  const max = ip?.version === 4 ? 32 : 128;
  if (!ip || !Number.isInteger(bits) || bits < 0 || bits > max) return null;
  return { version: ip.version, base: ip.value >> BigInt(max - bits), bits };
}

export function inRanges(ip: string, ranges: readonly Cidr[]): boolean {
  const parsed = parseIp(ip);
  if (!parsed) return false;
  const max = parsed.version === 4 ? 32 : 128;
  return ranges.some((r) => r.version === parsed.version && parsed.value >> BigInt(max - r.bits) === r.base);
}

/** Prefixes from a published range file; malformed entries are skipped. */
export function parseRangeFile(json: unknown): Cidr[] {
  const prefixes = (json as { prefixes?: { ipv4Prefix?: string; ipv6Prefix?: string }[] })?.prefixes;
  if (!Array.isArray(prefixes)) return [];
  return prefixes.flatMap((p) => {
    const cidr = parseCidr(p.ipv4Prefix ?? p.ipv6Prefix ?? "");
    return cidr ? [cidr] : [];
  });
}
