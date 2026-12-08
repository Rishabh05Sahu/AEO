import type { CitedFact, FactKind } from "@acknowleg/answer-engines";
import { namePattern } from "../../visibility/sentiment/evidence-text";

/** Per kind: name length bounds and how many are kept (integration directories are long). */
const LIMITS: Record<FactKind, { min: number; max: number; count: number }> = {
  feature: { min: 3, max: 120, count: 150 },
  integration: { min: 2, max: 60, count: 400 },
};

export interface VerifiedFact {
  kind: FactKind;
  /** As written on the page. */
  name: string;
  /** Normalized identity used to compare snapshots and competitors. */
  key: string;
  /** 1-based line of the snapshot text. */
  line: number;
}

/** "Salesforce", "salesforce" and "Sales-force" compare equal; "SAML SSO" stays distinct from "SSO". */
export const factKey = (name: string) =>
  name
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

/**
 * Keeps facts whose name appears in the cited line (whole words), within length limits, once per
 * kind and key. Every stored fact can therefore be pointed at on the page.
 */
export function verifyFacts(lines: string[], cited: CitedFact[]): { facts: VerifiedFact[]; dropped: number } {
  const seen = new Set<string>();
  const facts: VerifiedFact[] = [];
  let dropped = 0;
  for (const fact of cited) {
    const name = fact.name.replace(/\s+/g, " ").trim();
    const text = Number.isInteger(fact.line) ? lines[fact.line - 1] : undefined;
    const { min, max, count } = LIMITS[fact.kind];
    const key = factKey(name);
    const id = `${fact.kind}:${key}`;
    const valid =
      text !== undefined &&
      name.length >= min &&
      name.length <= max &&
      key.length > 0 &&
      namePattern([name]).test(text.replace(/\s+/g, " ")) &&
      !seen.has(id) &&
      facts.filter((f) => f.kind === fact.kind).length < count;
    if (!valid) {
      dropped += 1;
      continue;
    }
    seen.add(id);
    facts.push({ kind: fact.kind, name, key, line: fact.line });
  }
  return { facts, dropped };
}

export interface FactDiffEntry {
  kind: FactKind;
  change: "added" | "removed";
  name: string;
}

/** Features and integrations present in one extraction and not the other, compared by key. */
export function diffFacts(before: VerifiedFact[], after: VerifiedFact[]): FactDiffEntry[] {
  const ids = (facts: VerifiedFact[]) => new Set(facts.map((f) => `${f.kind}:${f.key}`));
  const old = ids(before);
  const now = ids(after);
  return [
    ...after
      .filter((f) => !old.has(`${f.kind}:${f.key}`))
      .map((f) => ({ kind: f.kind, change: "added" as const, name: f.name })),
    ...before
      .filter((f) => !now.has(`${f.kind}:${f.key}`))
      .map((f) => ({ kind: f.kind, change: "removed" as const, name: f.name })),
  ];
}
