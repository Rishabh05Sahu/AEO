import type { listOpportunities } from "@acknowleg/domain/opportunities";
import type { Route } from "next";
import Link from "next/link";
import { convertOpportunityAction, decideOpportunityAction } from "@/modules/planning/actions";
import { ActionButton } from "@/shared/components/action-button";
import { Badge } from "@/shared/components/ui/badge";
import { formatDateTime } from "@/shared/utilities/format";

type Opportunity = Awaited<ReturnType<typeof listOpportunities>>["opportunities"][number];

export const TYPE_LABEL: Record<string, string> = {
  visibility_decline: "Visibility decline",
  competitor_gain: "Competitor gain",
  citation_loss: "Citation loss",
  publisher: "Publisher",
  high_intent_prompt: "Buying question",
  missing_comparison: "Missing comparison page",
  content_gap: "Content gap",
  fact_issue: "Wrong fact",
  stale_claim: "Old claim",
  crawler_blocked: "Crawler blocked",
};

interface OpportunityListProps {
  orgSlug: string;
  brandId: string;
  opportunities: Opportunity[];
  canWrite: boolean;
}

const href = (orgSlug: string, link: string) => (/^https?:\/\//.test(link) ? link : `/o/${orgSlug}/${link}`);

/** AGT-03..13: detected opportunities with the rule, numbers and evidence behind each. */
export function OpportunityList({ orgSlug, brandId, opportunities, canWrite }: OpportunityListProps) {
  if (opportunities.length === 0) return <p className="text-sm text-muted-foreground">Nothing here.</p>;
  return (
    <ul className="divide-y rounded-lg border" aria-label="Opportunities">
      {opportunities.map((o) => {
        const decide = (decision: Parameters<typeof decideOpportunityAction>[3]) =>
          decideOpportunityAction.bind(null, orgSlug, brandId, o.id, decision);
        return (
          <li key={o.id} className="space-y-2 p-3 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <span className="w-10 text-lg font-semibold tabular-nums" aria-label={`Score ${o.score}`}>
                {o.score}
              </span>
              <span className="font-medium">{o.title}</span>
              <Badge variant="outline">{TYPE_LABEL[o.type] ?? o.type}</Badge>
              {o.status !== "open" ? <Badge variant="secondary">{o.status}</Badge> : null}
            </div>
            <p className="text-muted-foreground">{o.reason}</p>
            <p>
              <span className="font-medium">Suggested: </span>
              {o.suggestion}
            </p>
            <div className="flex flex-wrap items-center gap-3 text-xs">
              {o.evidence.map((e) =>
                e.link ? (
                  <a
                    key={e.label}
                    href={href(orgSlug, e.link)}
                    className="underline"
                    {...(/^https?:/.test(e.link) ? { target: "_blank", rel: "noreferrer noopener" } : {})}
                  >
                    {e.label}
                  </a>
                ) : (
                  <span key={e.label}>{e.label}</span>
                ),
              )}
              <span className="text-muted-foreground">
                First seen {formatDateTime(o.firstSeenAt)} · last {formatDateTime(o.lastSeenAt)}
              </span>
            </div>
            {canWrite ? (
              <div className="flex flex-wrap gap-2">
                {o.status === "open" || o.status === "snoozed" ? (
                  <>
                    <ActionButton size="sm" action={convertOpportunityAction.bind(null, orgSlug, brandId, o.id)}>
                      Create project
                    </ActionButton>
                    {o.status === "open" ? (
                      <ActionButton size="sm" variant="outline" action={decide({ action: "snooze", days: 7 })}>
                        Snooze 7 days
                      </ActionButton>
                    ) : null}
                    <ActionButton size="sm" variant="outline" action={decide({ action: "dismiss" })}>
                      Dismiss
                    </ActionButton>
                  </>
                ) : null}
                {o.status === "dismissed" ? (
                  <ActionButton size="sm" variant="outline" action={decide({ action: "reopen" })}>
                    Reopen
                  </ActionButton>
                ) : null}
              </div>
            ) : null}
            {o.status === "converted" && o.projectId ? (
              <Link
                href={`/o/${orgSlug}/brands/${brandId}/projects/${o.projectId}` as Route}
                className="text-xs underline"
              >
                Open project
              </Link>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}
