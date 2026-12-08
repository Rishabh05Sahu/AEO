/** Lines stored per side of a change; totals are kept separately. */
export const MAX_STORED_LINES = 100;

export interface LineDiff {
  added: string[];
  removed: string[];
}

/**
 * Lines present in one version but not the other, counted with multiplicity and in page order.
 * Order-insensitive on purpose: moving a block is not a content change, while a new price,
 * feature or changelog entry is.
 */
export function diffLines(before: string[], after: string[]): LineDiff {
  const remaining = (lines: string[]) => {
    const counts = new Map<string, number>();
    for (const line of lines) counts.set(line, (counts.get(line) ?? 0) + 1);
    return counts;
  };
  const only = (lines: string[], other: Map<string, number>) =>
    lines.filter((line) => {
      const count = other.get(line) ?? 0;
      if (count > 0) {
        other.set(line, count - 1);
        return false;
      }
      return true;
    });
  return { added: only(after, remaining(before)), removed: only(before, remaining(after)) };
}
