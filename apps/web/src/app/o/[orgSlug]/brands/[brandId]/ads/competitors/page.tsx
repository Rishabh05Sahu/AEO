import { getCompetitorAdsOverview } from "@acknowleg/domain/ads";
import type { Metadata, Route } from "next";
import Link from "next/link";
import { loadBrand } from "@/modules/brands/load-brand";
import { Badge } from "@/shared/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/shared/components/ui/card";
import { formatDateTime } from "@/shared/utilities/format";

export const metadata: Metadata = { title: "Competitor ads" };

export default async function CompetitorAdsOverviewPage({
  params,
}: PageProps<"/o/[orgSlug]/brands/[brandId]/ads/competitors">) {
  const { orgSlug, brandId } = await params;
  const { ctx, brand } = await loadBrand(orgSlug, brandId);
  const data = await getCompetitorAdsOverview(ctx, brand.id);
  const base = `/o/${orgSlug}/brands/${brand.id}`;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Competitor ads</CardTitle>
        <CardDescription>
          Ads your competitors run. Meta&apos;s official Ad Library API collects them automatically, but only for ads
          shown in the EU or UK. For other markets (such as the US or India), open each competitor&apos;s public ad
          library from its page and save the ads you want to keep. Counts follow rules {data.rulesVersion}.
          {data.libraryConfigured ? "" : " The Meta Ad Library API is not configured, so only saved ads appear."}
        </CardDescription>
      </CardHeader>
      <CardContent>
        {data.competitors.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Add competitors on the{" "}
            <Link className="underline" href={`${base}/competitors` as Route}>
              Competitors tab
            </Link>{" "}
            first.
          </p>
        ) : (
          <table className="w-full text-sm" aria-label="Competitor ads overview">
            <thead className="text-left text-muted-foreground">
              <tr>
                <th className="py-2 font-medium">Competitor</th>
                <th className="py-2 font-medium">Ads</th>
                <th className="py-2 font-medium">Active</th>
                <th className="py-2 font-medium">New in 7 days</th>
                <th className="py-2 font-medium">Running 30+ days</th>
                <th className="py-2 font-medium">Meta Ad Library (EU/UK)</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {data.competitors.map((c) => (
                <tr key={c.id}>
                  <td className="py-2">
                    <Link className="font-medium underline" href={`${base}/ads/competitors/${c.id}` as Route}>
                      {c.name}
                    </Link>
                  </td>
                  <td className="py-2">{c.total}</td>
                  <td className="py-2">{c.active}</td>
                  <td className="py-2">{c.new7}</td>
                  <td className="py-2">{c.longRunning}</td>
                  <td className="py-2 text-muted-foreground">
                    {c.source ? (
                      <span>
                        {c.source.lastStatus ?? "Waiting for the first sync"}
                        {c.source.lastSyncAt ? ` · ${formatDateTime(c.source.lastSyncAt)}` : ""}
                      </span>
                    ) : (
                      <Badge variant="outline">not set up</Badge>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </CardContent>
    </Card>
  );
}
