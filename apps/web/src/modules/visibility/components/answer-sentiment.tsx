import type { AnswerSentiment } from "@acknowleg/db";
import { Badge } from "@/shared/components/ui/badge";
import { SentimentBadge } from "./sentiment-badge";

/** Per-company tone for one answer, with the quoted sentence it is based on. */
export function AnswerSentimentList({ sentiments }: { sentiments: AnswerSentiment[] }) {
  if (sentiments.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        Not analyzed. Answers that mention a tracked company are analyzed a few seconds after collection; earlier
        answers can be analyzed from the visibility page.
      </p>
    );
  }
  const first = sentiments[0]!;
  return (
    <div className="space-y-3">
      <ul className="divide-y rounded-lg border" aria-label="Sentiment in this answer">
        {sentiments.map((s) => (
          <li key={s.id} className="space-y-1.5 p-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-medium">{s.entityName}</span>
              <SentimentBadge label={s.label} />
            </div>
            <blockquote className="border-l-2 pl-3 text-sm text-muted-foreground">“{s.excerpt}”</blockquote>
            {s.descriptors.length ? (
              <div className="flex flex-wrap gap-1.5">
                {s.descriptors.map((d) => (
                  <Badge key={d} variant="outline">
                    {d}
                  </Badge>
                ))}
              </div>
            ) : null}
          </li>
        ))}
      </ul>
      <p className="text-xs text-muted-foreground">
        Model-estimated by {first.engine} · {first.model} · {first.classifierVersion}.
      </p>
    </div>
  );
}
