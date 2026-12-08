import type { ContentGapReport, GapPriority } from "@acknowleg/domain/website";
import { Badge } from "@/shared/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/shared/components/ui/card";

const PRIORITY: Record<GapPriority, { label: string; variant: "default" | "secondary" | "outline" }> = {
  high: { label: "High priority", variant: "default" },
  medium: { label: "Medium", variant: "secondary" },
  low: { label: "Low", variant: "outline" },
};

/** Rule-based gaps between what buyers ask and which pages the site lists. */
export function ContentGapsCard({ report }: { report: ContentGapReport }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Content gaps</CardTitle>
        <CardDescription>
          Found by matching the URLs in your sitemaps against your competitors, tracked prompts and the last{" "}
          {report.windowDays} days of answers. The rules are literal, so a page whose URL uses other words can be
          missed.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {!report.hasInventory ? (
          <p className="text-sm text-muted-foreground">Build the page inventory below to see content gaps.</p>
        ) : null}
        {report.hasInventory && report.answers === 0 ? (
          <p className="text-sm text-muted-foreground">
            No answers collected yet: run monitoring to rank gaps by measured visibility and to check prompt coverage.
          </p>
        ) : null}
        {report.hasInventory && report.gaps.length === 0 ? (
          <p className="text-sm text-muted-foreground" role="status">
            No gaps found by these rules.
          </p>
        ) : null}
        {report.gaps.length > 0 ? (
          <ul className="divide-y rounded-lg border" aria-label="Content gaps">
            {report.gaps.map((gap) => (
              <li key={gap.key} className="space-y-1.5 p-3">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant={PRIORITY[gap.priority].variant}>{PRIORITY[gap.priority].label}</Badge>
                  <p className="text-sm font-medium">{gap.title}</p>
                </div>
                <p className="text-sm text-muted-foreground">{gap.reason}</p>
                <p className="text-sm">{gap.suggestion}</p>
              </li>
            ))}
          </ul>
        ) : null}
      </CardContent>
    </Card>
  );
}
