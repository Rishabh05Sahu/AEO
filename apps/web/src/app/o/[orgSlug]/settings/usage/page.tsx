import { getUsageSummary } from "@acknowleg/domain/usage";
import type { Metadata } from "next";
import { requireTenant } from "@/server/tenant";
import { PageHeader } from "@/shared/components/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/shared/components/ui/card";
import { formatPercent } from "@/shared/utilities/format";

export const metadata: Metadata = { title: "Usage" };

const NUMBER = new Intl.NumberFormat("en-US");

export default async function UsagePage({ params }: PageProps<"/o/[orgSlug]/settings/usage">) {
  const { orgSlug } = await params;
  const ctx = await requireTenant(orgSlug);
  const usage = await getUsageSummary(ctx);
  const { used, limit } = usage.answerEngineCalls;
  const ratio = limit > 0 ? Math.min(1, used / limit) : 1;

  return (
    <>
      <PageHeader title="Usage" description="Metered activity this calendar month (UTC)." />
      <div className="grid gap-4 md:grid-cols-3">
        <Card>
          <CardHeader>
            <CardDescription>Answer-engine calls</CardDescription>
            <CardTitle className="text-3xl tabular-nums">
              {NUMBER.format(used)} <span className="text-base text-muted-foreground">/ {NUMBER.format(limit)}</span>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="h-2 rounded-full bg-muted" role="progressbar" aria-valuenow={used} aria-valuemax={limit}>
              <div className="h-2 rounded-full bg-primary" style={{ width: formatPercent(ratio) }} />
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardDescription>Input tokens</CardDescription>
            <CardTitle className="text-3xl tabular-nums">{NUMBER.format(usage.inputTokens)}</CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader>
            <CardDescription>Output tokens</CardDescription>
            <CardTitle className="text-3xl tabular-nums">{NUMBER.format(usage.outputTokens)}</CardTitle>
          </CardHeader>
        </Card>
      </div>
      <p className="text-sm text-muted-foreground">
        Each monitoring run makes one call per active prompt per engine. Runs stop when the monthly limit is reached.
      </p>
    </>
  );
}
