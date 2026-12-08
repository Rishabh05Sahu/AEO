import { getFactCheck } from "@acknowleg/domain/factcheck";
import { can } from "@acknowleg/tenancy";
import type { Metadata } from "next";
import { loadBrand } from "@/modules/brands/load-brand";
import { checkAnswersAction, createClaimAction } from "@/modules/factcheck/actions";
import { ClaimForm } from "@/modules/factcheck/components/claim-form";
import { ClaimTable } from "@/modules/factcheck/components/claim-table";
import { IssueList } from "@/modules/factcheck/components/issue-list";
import { ActionButton } from "@/shared/components/action-button";
import { AutoRefresh } from "@/shared/components/auto-refresh";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/shared/components/ui/card";

export const metadata: Metadata = { title: "Facts" };

export default async function FactsPage({ params }: PageProps<"/o/[orgSlug]/brands/[brandId]/facts">) {
  const { orgSlug, brandId } = await params;
  const { ctx, brand } = await loadBrand(orgSlug, brandId);
  const data = await getFactCheck(ctx, brand.id);
  const canWrite = can(ctx, "brand:write");
  const running = data.latestBackfill?.status === "queued" || data.latestBackfill?.status === "running";
  const open = data.issues.filter((i) => i.status === "open").length;

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">FactCheck issues{open ? ` (${open} open)` : ""}</CardTitle>
          <CardDescription>
            Statements in AI answers that contradict your claims. An AI model compares each answer with your claims;
            every issue quotes the answer&apos;s own words, and price contradictions must state a different price.
            {` ${data.checkedAnswers} answers checked.`}
          </CardDescription>
          {canWrite && data.available && data.claims.some((c) => c.isActive) ? (
            <CardAction>
              <ActionButton
                action={checkAnswersAction.bind(null, orgSlug, brand.id)}
                variant="outline"
                size="sm"
                disabled={running}
              >
                Check recent answers
              </ActionButton>
            </CardAction>
          ) : null}
        </CardHeader>
        <CardContent>
          {running ? <AutoRefresh /> : null}
          {running ? (
            <p className="pb-3 text-sm text-muted-foreground" role="status">
              Checking answers…
            </p>
          ) : null}
          <IssueList orgSlug={orgSlug} brandId={brand.id} issues={data.issues} canWrite={canWrite} />
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Your claims</CardTitle>
          <CardDescription>
            What is true about {brand.name}: prices, features, integrations, certifications. New answers that mention{" "}
            {brand.name} are checked against active claims automatically.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {canWrite ? <ClaimForm action={createClaimAction.bind(null, orgSlug, brand.id)} /> : null}
          <ClaimTable orgSlug={orgSlug} brandId={brand.id} claims={data.claims} canWrite={canWrite} />
        </CardContent>
      </Card>
    </div>
  );
}
