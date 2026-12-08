import {
  getCompetitorFacts,
  getCompetitorPricing,
  getCompetitorSuggestions,
  getFeatureMatrix,
  listCompetitorChanges,
  listCompetitors,
  listWatchedPages,
} from "@acknowleg/domain/competitors";
import { can } from "@acknowleg/tenancy";
import { SwordsIcon } from "lucide-react";
import type { Metadata, Route } from "next";
import Link from "next/link";
import { loadBrand } from "@/modules/brands/load-brand";
import { createCompetitorAction, deleteCompetitorAction } from "@/modules/competitors/actions";
import { CompetitorChangesCard } from "@/modules/competitors/components/competitor-changes-card";
import { CompetitorFactsCard } from "@/modules/competitors/components/competitor-facts-card";
import { CompetitorForm } from "@/modules/competitors/components/competitor-form";
import { FeatureComparisonCard } from "@/modules/competitors/components/feature-comparison-card";
import { CompetitorPricingCard } from "@/modules/competitors/components/competitor-pricing-card";
import { SuggestedCompetitorsCard } from "@/modules/competitors/components/suggested-competitors-card";
import { WatchedPagesCard } from "@/modules/competitors/components/watched-pages-card";
import { AutoRefresh } from "@/shared/components/auto-refresh";
import { ConfirmActionButton } from "@/shared/components/confirm-action-button";
import { EmptyState } from "@/shared/components/empty-state";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/shared/components/ui/table";

export const metadata: Metadata = { title: "Competitors" };

export default async function CompetitorsPage({ params }: PageProps<"/o/[orgSlug]/brands/[brandId]/competitors">) {
  const { orgSlug, brandId } = await params;
  const { ctx, brand } = await loadBrand(orgSlug, brandId);
  const [competitors, pages, changes, pricing, suggestions, facts, matrix] = await Promise.all([
    listCompetitors(ctx, brand.id),
    listWatchedPages(ctx, brand.id),
    listCompetitorChanges(ctx, brand.id),
    getCompetitorPricing(ctx, brand.id),
    getCompetitorSuggestions(ctx, brand.id),
    getCompetitorFacts(ctx, brand.id),
    getFeatureMatrix(ctx, brand.id),
  ]);
  const firstCheckPending = pages.some((page) => page.isActive && !page.lastCheckedAt);
  const canWrite = can(ctx, "brand:write");

  return (
    <div className="space-y-6">
      <p className="text-sm text-muted-foreground">
        Competitors are detected in AI answers by name, alternative names and domain.
      </p>
      {canWrite ? <CompetitorForm action={createCompetitorAction.bind(null, orgSlug, brand.id)} /> : null}
      {competitors.length === 0 ? (
        <EmptyState
          icon={SwordsIcon}
          title="No competitors yet"
          description="Add the products buyers compare you with to measure share of voice."
        />
      ) : (
        <div className="rounded-lg border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Competitor</TableHead>
                <TableHead>Domain</TableHead>
                <TableHead>Alternative names</TableHead>
                <TableHead>Battlecard</TableHead>
                {canWrite ? <TableHead className="text-right">Actions</TableHead> : null}
              </TableRow>
            </TableHeader>
            <TableBody>
              {competitors.map((competitor) => (
                <TableRow key={competitor.id}>
                  <TableCell className="font-medium">{competitor.name}</TableCell>
                  <TableCell className="text-muted-foreground">{competitor.domain ?? "—"}</TableCell>
                  <TableCell className="text-muted-foreground">{competitor.aliases.join(", ") || "—"}</TableCell>
                  <TableCell>
                    <Link
                      href={`/o/${orgSlug}/brands/${brand.id}/competitors/${competitor.id}/battlecard` as Route}
                      className="text-sm underline"
                    >
                      Battlecard
                    </Link>
                  </TableCell>
                  {canWrite ? (
                    <TableCell className="text-right">
                      <ConfirmActionButton
                        size="sm"
                        label="Remove"
                        confirmLabel="Remove"
                        question={`Remove ${competitor.name}?`}
                        action={deleteCompetitorAction.bind(null, orgSlug, brand.id, competitor.id)}
                      />
                    </TableCell>
                  ) : null}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
      {suggestions.totalAnswers > 0 ? (
        <SuggestedCompetitorsCard orgSlug={orgSlug} brandId={brand.id} data={suggestions} canWrite={canWrite} />
      ) : null}
      {competitors.length > 0 ? (
        <>
          {firstCheckPending ? <AutoRefresh /> : null}
          <CompetitorPricingCard orgSlug={orgSlug} brandId={brand.id} pricing={pricing} canWrite={canWrite} />
          <FeatureComparisonCard
            orgSlug={orgSlug}
            brandId={brand.id}
            matrix={matrix}
            hasFeatures={facts.pages.some((p) => p.extraction?.status === "extracted")}
            canWrite={canWrite}
          />
          <CompetitorFactsCard orgSlug={orgSlug} brandId={brand.id} data={facts} canWrite={canWrite} />
          <CompetitorChangesCard basePath={`/o/${orgSlug}/brands/${brand.id}`} changes={changes} />
          <WatchedPagesCard
            orgSlug={orgSlug}
            brandId={brand.id}
            pages={pages}
            competitors={competitors}
            canWrite={canWrite}
          />
        </>
      ) : null}
    </div>
  );
}
