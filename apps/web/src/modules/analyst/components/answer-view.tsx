import type { getConversation } from "@acknowleg/domain/analyst";
import { projectFromActionAction } from "@/modules/analyst/actions";
import { ActionButton } from "@/shared/components/action-button";
import { Badge } from "@/shared/components/ui/badge";
import { formatDateTime } from "@/shared/utilities/format";

type Message = Awaited<ReturnType<typeof getConversation>>["messages"][number];

const TOOL_LABEL: Record<string, string> = {
  visibility_overview: "Visibility overview",
  prompt_visibility: "Prompt visibility",
  recent_answer_changes: "Recent answer changes",
  search_answers: "Answer search",
  open_opportunities: "Opportunities",
  fact_issues: "FactCheck issues",
  competitor_pricing: "Competitor pricing",
  content_gaps: "Content gaps",
  projects: "Projects",
};

interface AnswerViewProps {
  orgSlug: string;
  brandId: string;
  message: Message;
  canPlan: boolean;
}

const Cites = ({ messageId, cites }: { messageId: string; cites: string[] }) => (
  <span className="ml-1 inline-flex gap-1 align-middle">
    {cites.map((c) => (
      <a
        key={c}
        href={`#${messageId}-${c}`}
        className="rounded bg-muted px-1 text-xs tabular-nums underline-offset-2 hover:underline"
      >
        {c}
      </a>
    ))}
  </span>
);

/** AGT-02: the answer with each paragraph's sources, and the tool results exactly as returned. */
export function AnswerView({ orgSlug, brandId, message, canPlan }: AnswerViewProps) {
  if (message.status === "queued" || message.status === "running") {
    return (
      <p className="text-sm text-muted-foreground" role="status">
        Looking at your data…
      </p>
    );
  }
  if (message.status === "failed") {
    return (
      <p className="text-sm text-red-600" role="alert">
        No answer: {message.errorMessage}
      </p>
    );
  }
  const removed = Object.entries(message.dropped).filter(([, n]) => n > 0);
  return (
    <div className="space-y-3 text-sm">
      {message.paragraphs.length === 0 ? (
        <p className="text-muted-foreground">The available data did not support an answer.</p>
      ) : null}
      {message.paragraphs.map((p, i) => (
        <p key={i}>
          {p.text}
          <Cites messageId={message.id} cites={p.cites} />
        </p>
      ))}
      {message.limitations ? <p className="text-muted-foreground">Limitations: {message.limitations}</p> : null}
      {message.actions.length ? (
        <div className="space-y-2">
          <p className="font-medium">Suggested next steps</p>
          <ul className="space-y-2" aria-label="Suggested next steps">
            {message.actions.map((a, i) => (
              <li key={i} className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-2">
                <span>
                  {a.title}
                  <Cites messageId={message.id} cites={a.cites} />
                </span>
                {canPlan ? (
                  <ActionButton
                    size="sm"
                    variant="outline"
                    action={projectFromActionAction.bind(null, orgSlug, brandId, {
                      title: a.title,
                      question: message.question,
                    })}
                  >
                    Create project
                  </ActionButton>
                ) : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      <details>
        <summary className="cursor-pointer text-muted-foreground">
          Data used ({message.evidence.length} tool results) · {message.engine} {message.model} ·{" "}
          {message.answeredAt ? formatDateTime(message.answeredAt) : ""}
          {removed.length ? ` · removed: ${removed.map(([k, n]) => `${n} ${k}`).join(", ")}` : ""}
        </summary>
        <ul className="mt-2 space-y-2" aria-label="Tool results">
          {message.evidence.map((e) => (
            <li key={e.id} id={`${message.id}-${e.id}`} className="rounded-md border p-2">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="outline">{e.id}</Badge>
                <span className="font-medium">{TOOL_LABEL[e.tool] ?? e.tool}</span>
                {Object.entries(e.args).map(([k, v]) => (
                  <span key={k} className="text-xs text-muted-foreground">
                    {k}: {v}
                  </span>
                ))}
                {e.link ? (
                  <a href={`/o/${orgSlug}/${e.link}`} className="text-xs underline">
                    Open
                  </a>
                ) : null}
              </div>
              <ul className="mt-1 list-disc space-y-0.5 pl-5 text-xs">
                {e.facts.map((f, i) => (
                  <li key={i}>{f}</li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      </details>
    </div>
  );
}
