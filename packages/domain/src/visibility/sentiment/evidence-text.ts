export const wordCount = (text: string) => text.split(" ").filter((word) => /[\p{L}\p{N}]/u.test(word)).length;

export interface NamedTarget {
  ref: string;
  names: string[];
}

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Whole-word, case-insensitive pattern matching any of the names. */
export function namePattern(names: string[], flags = "iu"): RegExp {
  const alternatives = names.filter(Boolean).map(escape).join("|");
  return new RegExp(`(?<![\\p{L}\\p{N}])(?:${alternatives})(?![\\p{L}\\p{N}])`, flags);
}

/** A short segment such as "### 2. Mixpanel" or "Mixpanel:" that opens a company's section. */
const HEADING_MAX_WORDS = 8;

const named = (segment: string, targets: NamedTarget[]) => targets.filter((t) => namePattern(t.names).test(segment));

/**
 * Whether cited answer text is about `ref`, given the segments (see segmentAnswer) and the index
 * of the first cited segment:
 * 1. The excerpt names the company: yes. It names another tracked company but not this one: no.
 * 2. Otherwise it belongs to the section it sits in: the nearest earlier heading-like segment
 *    (at most 8 words) naming exactly one tracked company, e.g. "### 2. Mixpanel". Passing
 *    mentions inside a section ("Similar to Amplitude, …") do not change the section.
 * 3. Without headings (prose), the company named last before the excerpt.
 */
export function isAttributedSegment(
  segments: string[],
  firstCited: number,
  excerpt: string,
  ref: string,
  targets: NamedTarget[],
): boolean {
  const own = targets.find((t) => t.ref === ref);
  if (!own) return false;
  if (namePattern(own.names).test(excerpt)) return true;
  if (targets.some((t) => t.ref !== ref && namePattern(t.names).test(excerpt))) return false;

  for (let i = firstCited - 1; i >= 0; i--) {
    const segment = segments[i]!;
    const owners = named(segment, targets);
    if (owners.length === 1 && wordCount(segment) <= HEADING_MAX_WORDS) return owners[0]!.ref === ref;
  }
  for (let i = firstCited - 1; i >= 0; i--) {
    const segment = segments[i]!;
    let last: { ref: string; index: number } | null = null;
    for (const target of targets) {
      for (const match of segment.matchAll(namePattern(target.names, "giu"))) {
        if (!last || match.index > last.index) last = { ref: target.ref, index: match.index };
      }
    }
    if (last) return last.ref === ref;
  }
  return false;
}
