import { Badge } from "@/shared/components/ui/badge";
import { formatDate } from "@/shared/utilities/format";
import { formatMoney } from "./funnel-table";

interface Deal {
  id: string;
  name: string;
  status: string;
  amount: string;
  currency: string;
  createdAt: Date;
  closedAt: Date | null;
  leadAt: Date;
  fact: { class: string; evidence: string; lookbackDays: number };
  journey: { at: Date; channel: string; aiEngine: string | null; landingPath: string }[];
}

/** DIF-08 buyer journey: the tracked visits before the lead, then the deal, with why it is attributed. */
export function DealJourneys({ deals }: { deals: Deal[] }) {
  if (!deals.length) return <p className="text-sm text-muted-foreground">No AI-attributed deals in this period.</p>;
  return (
    <ul className="space-y-2 text-sm" aria-label="Attributed deals">
      {deals.map((d) => (
        <li key={d.id} className="rounded-md border p-2">
          <details>
            <summary className="flex cursor-pointer flex-wrap items-center gap-2">
              <Badge variant="outline">{d.fact.class}</Badge>
              <span className="font-medium">{d.name}</span>
              <span className="tabular-nums">{formatMoney({ [d.currency]: d.amount })}</span>
              <span className="text-muted-foreground">
                {d.status}
                {d.closedAt ? ` ${formatDate(d.closedAt)}` : ""}
              </span>
            </summary>
            <p className="mt-2 text-muted-foreground">
              {d.fact.evidence} (lookback {d.fact.lookbackDays} days).
            </p>
            <ol className="mt-2 space-y-1 border-l pl-3">
              {d.journey.map((s, i) => (
                <li key={`${i}`}>
                  {formatDate(s.at)} · {s.channel === "ai" ? `AI: ${s.aiEngine ?? "unknown"}` : s.channel} ·{" "}
                  {s.landingPath}
                </li>
              ))}
              <li>{formatDate(d.leadAt)} · became a lead</li>
              <li>
                {formatDate(d.createdAt)} · deal created{d.closedAt ? `; ${d.status} ${formatDate(d.closedAt)}` : ""}
              </li>
            </ol>
          </details>
        </li>
      ))}
    </ul>
  );
}
