import { describePricingChange, type getCompetitorPricing, type PriceKind } from "@acknowleg/domain/competitors";
import { requestPricingAction } from "@/modules/competitors/watch-actions";
import { ActionButton } from "@/shared/components/action-button";
import { Badge } from "@/shared/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/shared/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/shared/components/ui/table";
import { formatDateTime } from "@/shared/utilities/format";

const KIND: Record<PriceKind, string> = { paid: "Paid", free: "Free", custom: "Custom", unknown: "Not stated" };

interface CompetitorPricingCardProps {
  orgSlug: string;
  brandId: string;
  pricing: Awaited<ReturnType<typeof getCompetitorPricing>>;
  canWrite: boolean;
}

/** Plans read from watched pricing pages. Prices are the page's own words; nothing is estimated. */
export function CompetitorPricingCard({ orgSlug, brandId, pricing, canWrite }: CompetitorPricingCardProps) {
  if (pricing.pages.length === 0) return null;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Competitor pricing</CardTitle>
        <CardDescription>
          Plans read from each watched pricing page by an AI model that may only point at lines of the page; prices are
          quoted from those lines and parsed by rules. Usage-based prices behind calculators are not visible.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        {pricing.changes.length > 0 ? (
          <ul className="divide-y rounded-lg border" aria-label="Pricing changes">
            {pricing.changes.map((change) => (
              <li key={change.id} className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm">
                <span>
                  <span className="font-medium">{change.page.competitor.name}:</span> {describePricingChange(change)}
                </span>
                <span className="text-xs text-muted-foreground">{formatDateTime(change.detectedAt)}</span>
              </li>
            ))}
          </ul>
        ) : null}
        {pricing.pages.map((page) => {
          const extraction = page.extraction;
          const retry =
            canWrite && pricing.available && page.snapshotAt && (!extraction || extraction.status === "failed");
          return (
            <section key={page.id} className="space-y-2" aria-label={`${page.competitorName} pricing`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-medium">
                  {page.competitorName}{" "}
                  <span className="font-normal text-muted-foreground">
                    · {page.snapshotAt ? `as of ${formatDateTime(page.snapshotAt)}` : "not read yet"}
                    {extraction ? ` · ${extraction.engine} · ${extraction.model} · ${extraction.extractorVersion}` : ""}
                  </span>
                </p>
                {retry ? (
                  <ActionButton
                    size="sm"
                    variant="outline"
                    action={requestPricingAction.bind(null, orgSlug, brandId, page.id)}
                  >
                    Read pricing
                  </ActionButton>
                ) : null}
              </div>
              {extraction?.status === "failed" ? (
                <p className="text-sm text-destructive">Reading the plans failed: {extraction.errorMessage}</p>
              ) : null}
              {extraction?.status === "no_plans" ? (
                <p className="text-sm text-muted-foreground">No plans found in the page text.</p>
              ) : null}
              {extraction && extraction.plans.length > 0 ? (
                <Table aria-label={`${page.competitorName} plans`}>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Plan</TableHead>
                      <TableHead>Price on the page</TableHead>
                      <TableHead>Read as</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {extraction.plans.map((plan) => (
                      <TableRow key={plan.id}>
                        <TableCell className="font-medium">{plan.name}</TableCell>
                        <TableCell className="max-w-sm whitespace-normal">{plan.priceText ?? "—"}</TableCell>
                        <TableCell className="text-sm">
                          <Badge variant="outline">{KIND[plan.kind]}</Badge>{" "}
                          {plan.amount !== null && plan.kind === "paid"
                            ? `${plan.currency ?? ""} ${plan.amount.toString()}${plan.perUnit ? ` per ${plan.perUnit}` : ""}${plan.period ? ` / ${plan.period}` : ""}`
                            : ""}
                          <span className="block text-xs text-muted-foreground">
                            Page line{plan.evidenceLines.length > 1 ? "s" : ""} {plan.evidenceLines.join(", ")}
                          </span>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              ) : null}
            </section>
          );
        })}
      </CardContent>
    </Card>
  );
}
