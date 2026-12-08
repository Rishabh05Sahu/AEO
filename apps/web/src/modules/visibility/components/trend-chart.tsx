import type { VisibilityOverview } from "@acknowleg/domain/visibility";
import { formatPercent } from "@/shared/utilities/format";

const CHART_HEIGHT_PX = 120;
const DATE_LABEL = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

function label(date: string): string {
  return DATE_LABEL.format(new Date(`${date}T00:00:00Z`));
}

/**
 * Daily brand mention rate (single series: no legend; the card title names it).
 * Thin bars anchored to the baseline, rounded data ends, 2px gaps, a hover tooltip per bar
 * and an equivalent table for assistive technology.
 */
export function TrendChart({ daily }: { daily: VisibilityOverview["daily"] }) {
  if (daily.length < 2) {
    return <p className="text-sm text-muted-foreground">The trend appears after answers from at least two days.</p>;
  }
  const first = daily[0];
  const last = daily.at(-1);

  return (
    <figure className="space-y-2">
      <div className="relative" style={{ height: CHART_HEIGHT_PX }} aria-hidden>
        <div className="absolute inset-x-0 top-0 border-t border-dashed border-border" />
        <div className="absolute inset-x-0 top-1/2 border-t border-dashed border-border" />
        <div className="absolute inset-0 flex items-end gap-0.5 border-b border-border">
          {daily.map((day) => (
            <div key={day.date} className="group relative flex h-full flex-1 items-end justify-center">
              <div
                className="w-full max-w-6 rounded-t-[4px] bg-primary transition-opacity group-hover:opacity-80"
                style={{ height: `${Math.max(day.brandMentionRate * 100, 1)}%` }}
              />
              <div className="pointer-events-none absolute bottom-full z-10 mb-1 hidden rounded-md border bg-popover px-2 py-1 text-xs whitespace-nowrap text-popover-foreground shadow-sm group-hover:block">
                {label(day.date)}: {formatPercent(day.brandMentionRate)} of {day.answers} answers
              </div>
            </div>
          ))}
        </div>
      </div>
      <div className="flex justify-between text-xs text-muted-foreground" aria-hidden>
        <span>{first ? label(first.date) : ""}</span>
        <span>{last ? `${label(last.date)} · ${formatPercent(last.brandMentionRate)}` : ""}</span>
      </div>
      <table className="sr-only">
        <caption>Daily brand mention rate</caption>
        <thead>
          <tr>
            <th>Date</th>
            <th>Mention rate</th>
            <th>Answers</th>
          </tr>
        </thead>
        <tbody>
          {daily.map((day) => (
            <tr key={day.date}>
              <td>{day.date}</td>
              <td>{formatPercent(day.brandMentionRate)}</td>
              <td>{day.answers}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}
