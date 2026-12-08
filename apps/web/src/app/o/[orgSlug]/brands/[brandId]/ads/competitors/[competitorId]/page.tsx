import { AD_SOURCE_LABEL, COMPETITOR_AD_PLATFORM_LABEL, getCompetitorAds } from "@acknowleg/domain/ads";
import { can } from "@acknowleg/tenancy";
import { ArrowLeftIcon, ExternalLinkIcon } from "lucide-react";
import type { Metadata, Route } from "next";
import Link from "next/link";
import { AdSourceCard, ManualAdCard } from "@/modules/ads/components/competitor-ad-forms";
import { deleteManualAdAction } from "@/modules/ads/research-actions";
import { loadBrand, orNotFound } from "@/modules/brands/load-brand";
import { ActionButton } from "@/shared/components/action-button";
import { AutoRefresh } from "@/shared/components/auto-refresh";
import { Badge } from "@/shared/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/shared/components/ui/card";
import { Input } from "@/shared/components/ui/input";
import { formatDateTime } from "@/shared/utilities/format";

export const metadata: Metadata = { title: "Competitor ads" };
const day = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);

export default async function CompetitorAdsPage({
  params,
  searchParams,
}: PageProps<"/o/[orgSlug]/brands/[brandId]/ads/competitors/[competitorId]">) {
  const { orgSlug, brandId, competitorId } = await params;
  const query = await searchParams;
  const pick = (key: string) => (typeof query[key] === "string" ? query[key] : undefined);
  const { ctx, brand } = await loadBrand(orgSlug, brandId);
  const data = await orNotFound(() =>
    getCompetitorAds(ctx, brand.id, competitorId, {
      platform: pick("platform"),
      source: pick("source"),
      country: pick("country"),
    }),
  );
  const canWrite = can(ctx, "ads:write");
  const base = `/o/${orgSlug}/brands/${brand.id}/ads/competitors/${data.competitor.id}`;
  const syncing = data.libraryConfigured && data.source !== null && data.source.lastSyncAt === null;
  const long = new Map(data.insights.longRunning.map((l) => [l.id, l.days]));
  const active = new Set(data.insights.active);

  return (
    <div className="space-y-6">
      {syncing ? <AutoRefresh /> : null}
      <Link
        href={`/o/${orgSlug}/brands/${brand.id}/ads/competitors` as Route}
        className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeftIcon className="size-4" aria-hidden /> All competitors
      </Link>
      <h2 className="text-lg font-semibold">Ads: {data.competitor.name}</h2>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Find their ads</CardTitle>
          <CardDescription>
            Public ad libraries, opened in your browser. Acknowleg does not read these pages; save the ads you want to
            track below.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <form className="flex flex-wrap items-end gap-2" aria-label="Library country">
            <label className="grid gap-1.5 text-sm font-medium">
              Country (2-letter code, or ALL)
              <Input name="country" defaultValue={pick("country") ?? "ALL"} maxLength={3} className="w-28" />
            </label>
            <button type="submit" className="h-9 rounded-md border px-3 text-sm">
              Update links
            </button>
          </form>
          <ul className="flex flex-wrap gap-3 text-sm" aria-label="Ad library links">
            {data.links.map((link) => (
              <li key={link.platform}>
                <a
                  href={link.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 underline"
                >
                  {link.label} <ExternalLinkIcon className="size-3.5" aria-hidden />
                </a>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Insights</CardTitle>
          <CardDescription>
            Counted by rules ({data.rulesVersion}) over the {data.insights.total} stored ads. &quot;Active&quot; is only
            known for ads from the Meta Ad Library.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 text-sm md:grid-cols-4">
          <div>
            <div className="text-2xl font-semibold">{data.insights.active.length}</div>
            <div className="text-muted-foreground">active</div>
          </div>
          <div>
            <div className="text-2xl font-semibold">{data.insights.new7.length}</div>
            <div className="text-muted-foreground">new in 7 days ({data.insights.new30.length} in 30)</div>
          </div>
          <div>
            <div className="text-2xl font-semibold">{data.insights.longRunning.length}</div>
            <div className="text-muted-foreground">running 30+ days (likely working)</div>
          </div>
          <div className="space-y-1">
            <div className="font-medium">Top landing domains</div>
            {data.insights.landingDomains.length ? (
              <ul>
                {data.insights.landingDomains.map((d) => (
                  <li key={d.value}>
                    {d.value} · {d.count}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-muted-foreground">None recorded</p>
            )}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Ads</CardTitle>
          <CardDescription>
            <Link href={base as Route} className="underline">
              All
            </Link>{" "}
            ·{" "}
            <Link href={`${base}?source=library` as Route} className="underline">
              From the Meta Ad Library
            </Link>{" "}
            ·{" "}
            <Link href={`${base}?source=manual` as Route} className="underline">
              Saved manually
            </Link>
          </CardDescription>
        </CardHeader>
        <CardContent>
          {data.ads.length === 0 ? (
            <p className="text-sm text-muted-foreground">No ads yet.</p>
          ) : (
            <ul className="grid gap-3 md:grid-cols-2" aria-label="Competitor ads">
              {data.ads.map((ad) => (
                <li key={ad.id} className="space-y-2 rounded-lg border p-3 text-sm">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="outline">{AD_SOURCE_LABEL[ad.source] ?? ad.source}</Badge>
                    <Badge variant="outline">
                      {COMPETITOR_AD_PLATFORM_LABEL[ad.platform as keyof typeof COMPETITOR_AD_PLATFORM_LABEL] ??
                        ad.platform}
                    </Badge>
                    {active.has(ad.id) ? <Badge>active</Badge> : null}
                    {long.has(ad.id) ? <Badge variant="secondary">{long.get(ad.id)} days running</Badge> : null}
                  </div>
                  {ad.titles[0] ? <p className="font-medium">{ad.titles[0]}</p> : null}
                  {ad.bodies[0] ? <p className="whitespace-pre-line">{ad.bodies[0]}</p> : null}
                  {ad.bodies.length > 1 ? (
                    <p className="text-xs text-muted-foreground">+{ad.bodies.length - 1} more text versions</p>
                  ) : null}
                  {ad.hasScreenshot ? (
                    // eslint-disable-next-line @next/next/no-img-element -- served by an authorized route
                    <img
                      src={`${base}/screenshots/${ad.id}`}
                      alt={`Screenshot of the ${data.competitor.name} ad`}
                      className="max-h-80 rounded border"
                    />
                  ) : null}
                  <p className="text-xs text-muted-foreground">
                    {[
                      ad.deliveryStart ? `Started ${day(ad.deliveryStart)}` : null,
                      ad.deliveryStop ? `ended ${day(ad.deliveryStop)}` : null,
                      ad.countries.length ? ad.countries.join(", ") : null,
                      ad.publisherPlatforms.length ? ad.publisherPlatforms.join(", ") : null,
                      ad.capturedBy ? `saved by ${ad.capturedBy} ${formatDateTime(ad.createdAt)}` : null,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                  {ad.notes ? <p className="text-xs">Note: {ad.notes}</p> : null}
                  <div className="flex flex-wrap items-center gap-3">
                    {ad.snapshotUrl ? (
                      <a href={ad.snapshotUrl} target="_blank" rel="noopener noreferrer" className="text-xs underline">
                        View in the Ad Library
                      </a>
                    ) : null}
                    {ad.linkUrl ? (
                      <a
                        href={ad.linkUrl}
                        target="_blank"
                        rel="noopener noreferrer nofollow"
                        className="text-xs underline"
                      >
                        Landing page
                      </a>
                    ) : null}
                    {canWrite && ad.source === "manual" ? (
                      <ActionButton
                        size="sm"
                        variant="outline"
                        action={deleteManualAdAction.bind(null, orgSlug, brand.id, data.competitor.id, ad.id)}
                      >
                        Remove
                      </ActionButton>
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      {canWrite ? <ManualAdCard orgSlug={orgSlug} brandId={brand.id} competitorId={data.competitor.id} /> : null}

      <AdSourceCard
        orgSlug={orgSlug}
        brandId={brand.id}
        competitorId={data.competitor.id}
        source={data.source}
        libraryConfigured={data.libraryConfigured}
        canWrite={canWrite}
      />
    </div>
  );
}
