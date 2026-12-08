import { CREATIVE_LIMITS, CREATIVE_PLATFORM_LABEL, getCreativeSet } from "@acknowleg/domain/ads";
import { can } from "@acknowleg/tenancy";
import { ArrowLeftIcon } from "lucide-react";
import type { Metadata, Route } from "next";
import Link from "next/link";
import { loadBrand, orNotFound } from "@/modules/brands/load-brand";
import { CopyButton } from "@/modules/ads/components/copy-button";
import { decideVariantAction } from "@/modules/ads/research-actions";
import { ActionButton } from "@/shared/components/action-button";
import { AutoRefresh } from "@/shared/components/auto-refresh";
import { Badge } from "@/shared/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/shared/components/ui/card";
import { formatDateTime } from "@/shared/utilities/format";

export const metadata: Metadata = { title: "Ad copy draft" };

const DROP_LABEL: Record<string, string> = {
  over_limit: "over the platform's character limit",
  missing_fields: "missing required text",
  copies_competitor: "copied a competitor ad",
  duplicate: "duplicate",
  too_many: "beyond the maximum",
  lines_removed: "single headlines or descriptions over the limit (removed)",
};

function Count({ text, max }: { text: string; max: number }) {
  return (
    <span className={`text-xs ${text.length > max ? "text-destructive" : "text-muted-foreground"}`}>
      {text.length}/{max}
    </span>
  );
}

export default async function CreativeSetPage({
  params,
}: PageProps<"/o/[orgSlug]/brands/[brandId]/ads/creatives/[setId]">) {
  const { orgSlug, brandId, setId } = await params;
  const { ctx, brand } = await loadBrand(orgSlug, brandId);
  const set = await orNotFound(() => getCreativeSet(ctx, brand.id, setId));
  const canApprove = can(ctx, "ads:approve");
  const base = `/o/${orgSlug}/brands/${brand.id}/ads/creatives`;
  const approved = set.variants.filter((v) => v.status === "approved").length;
  const dropped = Object.entries(set.dropped).filter(([, n]) => n > 0);
  const evidenceById = new Map(set.evidence.map((e) => [e.id, e]));

  return (
    <div className="space-y-6">
      {set.status === "pending" ? <AutoRefresh /> : null}
      <Link
        href={base as Route}
        className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeftIcon className="size-4" aria-hidden /> All drafts
      </Link>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <h2 className="text-lg font-semibold">
            {CREATIVE_PLATFORM_LABEL[set.platform as keyof typeof CREATIVE_PLATFORM_LABEL] ?? set.platform}:{" "}
            {set.brief.objective}
          </h2>
          <p className="text-sm text-muted-foreground">
            AI draft: review before running. Audience: {set.brief.audience}
            {set.brief.offer ? ` · Offer: ${set.brief.offer}` : ""}
            {set.brief.landingUrl ? ` · ${set.brief.landingUrl}` : ""}
          </p>
          <div className="flex flex-wrap gap-2 pt-1 text-xs">
            <Badge variant="outline">Requested {formatDateTime(set.createdAt)}</Badge>
            {set.engine && set.model !== "none" ? (
              <Badge variant="outline">
                {set.engine} · {set.model} · {set.writerVersion}
              </Badge>
            ) : null}
          </div>
        </div>
        {approved > 0 ? (
          <a href={`${base}/${set.id}/export`} className="rounded-md border px-3 py-1.5 text-sm">
            Export {approved} approved (CSV)
          </a>
        ) : null}
      </div>

      {set.status === "pending" ? (
        <p className="text-sm text-muted-foreground" role="status">
          Writing drafts…
        </p>
      ) : null}
      {set.status === "failed" ? (
        <p className="text-sm text-destructive" role="alert">
          Could not write drafts: {set.error}
        </p>
      ) : null}
      {set.status === "insufficient_evidence" ? (
        <p className="text-sm" role="status">
          Not enough facts to write from ({set.evidence.length} found, 3 needed). Add claims on the FactCheck tab, a
          brand description, or a landing page on {brand.domain}.{set.error ? ` ${set.error}.` : ""}
        </p>
      ) : null}
      {set.status === "ready" && set.error ? <p className="text-sm text-muted-foreground">{set.error}.</p> : null}
      {dropped.length ? (
        <p className="text-sm text-muted-foreground">
          Removed by checks: {dropped.map(([reason, n]) => `${n} ${DROP_LABEL[reason] ?? reason}`).join("; ")}.
        </p>
      ) : null}

      <ul className="space-y-3" aria-label="Ad variants">
        {set.variants.map((v) => {
          const f = v.fields;
          const copyText =
            f.platform === "google_rsa"
              ? [...f.headlines, ...f.descriptions].join("\n")
              : [f.primaryText, f.headline, f.description].filter(Boolean).join("\n");
          return (
            <li key={v.id}>
              <Card>
                <CardHeader>
                  <CardTitle className="flex flex-wrap items-center gap-2 text-base">
                    {v.angle}
                    <Badge
                      variant={
                        v.status === "approved" ? "default" : v.status === "rejected" ? "destructive" : "outline"
                      }
                    >
                      {v.status}
                    </Badge>
                    {v.cta ? <Badge variant="outline">{v.cta.replace(/_/g, " ").toLowerCase()}</Badge> : null}
                  </CardTitle>
                  {v.cites.length ? (
                    <CardDescription>
                      Based on{" "}
                      {v.cites.map((c) => `[${c}] ${evidenceById.get(c)?.text.slice(0, 80) ?? ""}`).join(" · ")}
                    </CardDescription>
                  ) : (
                    <CardDescription>Cites no evidence.</CardDescription>
                  )}
                </CardHeader>
                <CardContent className="space-y-3 text-sm">
                  {f.platform === "google_rsa" ? (
                    <div className="grid gap-3 md:grid-cols-2">
                      <div>
                        <div className="font-medium">Headlines</div>
                        <ol className="list-decimal space-y-0.5 pl-5">
                          {f.headlines.map((h) => (
                            <li key={h}>
                              {h} <Count text={h} max={CREATIVE_LIMITS.google_rsa.headline} />
                            </li>
                          ))}
                        </ol>
                      </div>
                      <div>
                        <div className="font-medium">Descriptions</div>
                        <ol className="list-decimal space-y-0.5 pl-5">
                          {f.descriptions.map((d) => (
                            <li key={d}>
                              {d} <Count text={d} max={CREATIVE_LIMITS.google_rsa.description} />
                            </li>
                          ))}
                        </ol>
                      </div>
                    </div>
                  ) : (
                    <dl className="space-y-1">
                      <div>
                        <dt className="font-medium">{f.platform === "meta" ? "Primary text" : "Intro text"}</dt>
                        <dd>
                          {f.primaryText}{" "}
                          <Count
                            text={f.primaryText}
                            max={
                              f.platform === "meta"
                                ? CREATIVE_LIMITS.meta.primarySoft
                                : CREATIVE_LIMITS.linkedin.primarySoft
                            }
                          />
                        </dd>
                      </div>
                      <div>
                        <dt className="font-medium">Headline</dt>
                        <dd>
                          {f.headline}{" "}
                          <Count
                            text={f.headline}
                            max={
                              f.platform === "meta"
                                ? CREATIVE_LIMITS.meta.headline
                                : CREATIVE_LIMITS.linkedin.headlineSoft
                            }
                          />
                        </dd>
                      </div>
                      {f.description ? (
                        <div>
                          <dt className="font-medium">Description</dt>
                          <dd>{f.description}</dd>
                        </div>
                      ) : null}
                    </dl>
                  )}
                  {v.flags.length ? (
                    <ul className="space-y-1" aria-label="Warnings">
                      {v.flags.map((flag) => (
                        <li
                          key={flag.message}
                          className="rounded-md border border-amber-300 bg-amber-50 p-1.5 text-xs dark:bg-amber-950"
                        >
                          {flag.message}
                        </li>
                      ))}
                    </ul>
                  ) : null}
                  <div className="flex flex-wrap gap-2">
                    <CopyButton text={copyText} />
                    {canApprove && v.status !== "approved" ? (
                      <ActionButton
                        size="sm"
                        action={decideVariantAction.bind(null, orgSlug, brand.id, set.id, v.id, "approved")}
                      >
                        Approve
                      </ActionButton>
                    ) : null}
                    {canApprove && v.status !== "rejected" ? (
                      <ActionButton
                        size="sm"
                        variant="outline"
                        action={decideVariantAction.bind(null, orgSlug, brand.id, set.id, v.id, "rejected")}
                      >
                        Reject
                      </ActionButton>
                    ) : null}
                  </div>
                </CardContent>
              </Card>
            </li>
          );
        })}
      </ul>

      {set.contextAds.length ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Competitor ads given as context</CardTitle>
            <CardDescription>The drafts were told to stand apart from these and never copy them.</CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="space-y-1 text-sm">
              {set.contextAds.map((ad) => (
                <li key={ad.id}>
                  <span className="font-medium">{ad.competitor.name}:</span>{" "}
                  {[ad.titles[0], ad.bodies[0]].filter(Boolean).join(" · ")}
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      ) : null}

      {set.evidence.length ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Evidence</CardTitle>
            <CardDescription>The only facts the drafts were allowed to state.</CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="space-y-1 text-sm" aria-label="Evidence">
              {set.evidence.map((e) => (
                <li key={e.id}>
                  <span className="font-mono text-xs">[{e.id}]</span> {e.text}
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
