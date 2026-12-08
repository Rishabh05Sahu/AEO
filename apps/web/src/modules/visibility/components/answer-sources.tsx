import type { getAnswerEvidence } from "@acknowleg/domain/visibility";
import { Badge } from "@/shared/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/shared/components/ui/table";

type Evidence = Awaited<ReturnType<typeof getAnswerEvidence>>;

const OWNER_LABELS = { brand: "Your site", competitor: "Competitor", other: "Third party" } as const;

export function AnswerSources({ citations }: { citations: Evidence["citations"] }) {
  if (citations.length === 0) return <p className="text-sm text-muted-foreground">This answer cited no sources.</p>;
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Source</TableHead>
          <TableHead>Type</TableHead>
          <TableHead>Usage</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {citations.map((citation) => (
          <TableRow key={citation.id}>
            <TableCell className="max-w-lg whitespace-normal">
              <a
                href={citation.url}
                target="_blank"
                rel="noopener noreferrer nofollow"
                className="font-medium hover:underline"
              >
                {citation.title ?? citation.domain}
              </a>
              <p className="truncate text-xs text-muted-foreground">{citation.url}</p>
            </TableCell>
            <TableCell>
              <Badge variant={citation.owner === "brand" ? "default" : "outline"}>{OWNER_LABELS[citation.owner]}</Badge>
            </TableCell>
            <TableCell className="text-muted-foreground">{citation.inline ? "Cited in answer" : "Consulted"}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

export function AnswerMentions({ mentions }: { mentions: Evidence["mentions"] }) {
  if (mentions.length === 0) {
    return <p className="text-sm text-muted-foreground">Neither your brand nor tracked competitors were mentioned.</p>;
  }
  return (
    <ol className="grid gap-2">
      {mentions.map((mention) => (
        <li key={mention.id} className="flex items-center gap-2 text-sm">
          <span className="w-6 text-muted-foreground tabular-nums">#{mention.position}</span>
          <span className="font-medium">{mention.entityName}</span>
          {mention.competitorId === null ? <Badge variant="secondary">You</Badge> : null}
          <span className="text-muted-foreground">
            matched “{mention.matchedText}” · {mention.occurrences}×
          </span>
        </li>
      ))}
    </ol>
  );
}
