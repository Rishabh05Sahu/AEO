import type { ContentScore } from "@acknowleg/domain/content";
import { CheckIcon, XIcon } from "lucide-react";

interface ScorePanelProps {
  score: ContentScore;
  flags: { excerpt: string; numbers: string[] }[];
}

/** CNT-23/33: the rule-based checks for the latest version and the numbers to verify. */
export function ScorePanel({ score, flags }: ScorePanelProps) {
  return (
    <div className="space-y-3">
      <p className="text-sm">
        <span className="text-2xl font-semibold tabular-nums">{score.score}</span>
        <span className="text-muted-foreground"> / 100 · {score.version}</span>
      </p>
      <ul className="space-y-1.5 text-sm" aria-label="Optimization checks">
        {score.checks.map((check) => (
          <li key={check.id} className="flex gap-2">
            {check.passed ? (
              <CheckIcon className="mt-0.5 size-4 shrink-0 text-emerald-600" aria-label="Passed" />
            ) : (
              <XIcon className="mt-0.5 size-4 shrink-0 text-red-600" aria-label="Not passed" />
            )}
            <span>
              <span className="font-medium">{check.label}</span>{" "}
              <span className="text-muted-foreground">{check.detail}</span>
            </span>
          </li>
        ))}
      </ul>
      {flags.length ? (
        <div className="space-y-1.5" aria-label="Unsupported numbers">
          <p className="text-sm font-medium">Check these numbers: they are not in your claims or evidence</p>
          <ul className="space-y-1 text-sm">
            {flags.map((flag) => (
              <li key={flag.excerpt} className="border-l-2 border-l-amber-500 pl-2">
                {flag.excerpt} <span className="text-xs text-muted-foreground">({flag.numbers.join(", ")})</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
