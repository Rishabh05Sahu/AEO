const DATE_FORMAT = new Intl.DateTimeFormat("en-US", { dateStyle: "medium" });
const DATE_TIME_FORMAT = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short" });

export function formatDate(value: Date): string {
  return DATE_FORMAT.format(value);
}

export function formatDateTime(value: Date): string {
  return DATE_TIME_FORMAT.format(value);
}

/** 0–1 ratio as a whole-number percentage, e.g. 0.425 → "43%". */
export function formatPercent(ratio: number): string {
  return `${Math.round(ratio * 100)}%`;
}
