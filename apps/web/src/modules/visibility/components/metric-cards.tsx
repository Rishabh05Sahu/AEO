import type { VisibilityOverview } from "@acknowleg/domain/visibility";
import { Card, CardDescription, CardHeader, CardTitle } from "@/shared/components/ui/card";
import { formatPercent } from "@/shared/utilities/format";

/** Headline numbers for the monitored brand (competitorId === null) in the selected window. */
export function MetricCards({ overview }: { overview: VisibilityOverview }) {
  const brand = overview.entities.find((entity) => entity.competitorId === null);
  const metrics = [
    { label: "Answers analysed", value: String(overview.totalAnswers) },
    { label: "Brand mention rate", value: brand ? formatPercent(brand.mentionRate) : "—" },
    { label: "Share of voice", value: brand ? formatPercent(brand.shareOfVoice) : "—" },
    { label: "Average position", value: brand?.averagePosition ? `#${brand.averagePosition.toFixed(1)}` : "—" },
  ];

  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      {metrics.map((metric) => (
        <Card key={metric.label}>
          <CardHeader>
            <CardDescription>{metric.label}</CardDescription>
            <CardTitle className="text-3xl tabular-nums">{metric.value}</CardTitle>
          </CardHeader>
        </Card>
      ))}
    </div>
  );
}
