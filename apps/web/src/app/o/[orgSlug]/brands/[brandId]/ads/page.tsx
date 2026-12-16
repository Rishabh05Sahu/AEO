import { AD_PLATFORMS, getAds, PLATFORM_LABEL } from "@statwide/domain/ads";
import { can } from "@statwide/tenancy";
import type { Metadata, Route } from "next";
import Link from "next/link";
import { loadBrand } from "@/modules/brands/load-brand";
import { createAccountAction, importReportAction, requestChangeAction } from "@/modules/ads/actions";
import { CampaignTable } from "@/modules/ads/components/campaign-table";
import { ChangesList } from "@/modules/ads/components/changes-list";
import { SpendApiCard } from "@/modules/ads/components/spend-api-card";
import { ActionForm } from "@/shared/components/action-form";
import { AutoRefresh } from "@/shared/components/auto-refresh";
import { Badge } from "@/shared/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/shared/components/ui/card";
import { Input } from "@/shared/components/ui/input";
import { formatDateTime } from "@/shared/utilities/format";

export const metadata: Metadata = { title: "Ads" };
const box = "h-9 rounded-md border border-input bg-transparent px-2 text-sm font-normal";
const day = (d: Date) => d.toISOString().slice(0, 10);

export default async function AdsPage({ params, searchParams }: PageProps<"/o/[orgSlug]/brands/[brandId]/ads">) {
  const { orgSlug, brandId } = await params;
  const account = (await searchParams).account;
  const { ctx, brand } = await loadBrand(orgSlug, brandId);
  const ads = await getAds(ctx, brand.id, typeof account === "string" ? account : undefined);
  const canWrite = can(ctx, "ads:write");
  const base = `/o/${orgSlug}/brands/${brand.id}/ads`;
  const current = ads.account;
  const applying = ads.changes.some((c) => c.status === "approved" || c.status === "executing");

  return (
    <div className="space-y-6">
      {applying ? <AutoRefresh /> : null}
      {canWrite
        ? (["google_ads", "linkedin"] as const).map((p) => (
            <SpendApiCard key={p} ctx={ctx} orgSlug={orgSlug} brandId={brand.id} platform={p} />
          ))
        : null}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Ad accounts</CardTitle>
          <CardDescription>
            Performance comes from campaign reports you export from Google Ads, Meta Ads Manager or LinkedIn Campaign
            Manager (broken down by day) and upload here, or, for Meta, from a direct connection:{" "}
            <Link href={`${base}/meta` as Route} className="underline">
              Connect Meta
            </Link>
            . Google Ads and LinkedIn API access need credentials only you can obtain; see below.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {ads.accounts.length ? (
            <nav className="flex flex-wrap gap-2" aria-label="Ad accounts">
              {ads.accounts.map((a) => (
                <Link
                  key={a.id}
                  href={`${base}?account=${a.id}` as Route}
                  aria-current={a.id === current?.id ? "page" : undefined}
                  className="rounded-md border px-3 py-1 text-sm aria-[current=page]:bg-muted"
                >
                  {a.name} · {PLATFORM_LABEL[a.platform as keyof typeof PLATFORM_LABEL]}
                </Link>
              ))}
            </nav>
          ) : null}
          {canWrite ? (
            <ActionForm
              action={createAccountAction.bind(null, orgSlug, brand.id)}
              submitLabel="Add account"
              className="max-w-2xl"
            >
              <div className="grid gap-3 md:grid-cols-3">
                <label className="grid gap-1.5 text-sm font-medium">
                  Platform
                  <select name="platform" className={box}>
                    {AD_PLATFORMS.map((p) => (
                      <option key={p} value={p}>
                        {PLATFORM_LABEL[p]}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="grid gap-1.5 text-sm font-medium">
                  Account name
                  <Input name="name" required minLength={2} maxLength={100} />
                </label>
                <label className="grid gap-1.5 text-sm font-medium">
                  Currency
                  <Input name="currency" required defaultValue="USD" maxLength={3} />
                </label>
              </div>
            </ActionForm>
          ) : null}
        </CardContent>
      </Card>

      {current ? (
        <>
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                {current.name} <Badge variant="outline">report imports</Badge>
              </CardTitle>
              <CardDescription>
                {ads.window
                  ? `Last ${ads.window.days} days of imported data: ${day(ads.window.from)} to ${day(ads.window.to)}. Amounts in ${current.currency}.`
                  : "No report imported yet."}
                {ads.imports[0]
                  ? ` Latest file: ${ads.imports[0].filename} (${formatDateTime(ads.imports[0].createdAt)}).`
                  : ""}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {ads.metrics ? (
                <CampaignTable rows={ads.metrics.campaigns} total={ads.metrics.total} currency={current.currency} />
              ) : null}
              {canWrite ? (
                <ActionForm
                  action={importReportAction.bind(null, orgSlug, brand.id, current.id)}
                  submitLabel="Import report"
                  resetOnSuccess
                  className="max-w-xl"
                >
                  <label className="grid gap-1.5 text-sm font-medium">
                    Campaign report (CSV, one row per campaign per day)
                    <input type="file" name="file" accept=".csv,text/csv" required className="text-sm font-normal" />
                  </label>
                </ActionForm>
              ) : null}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Recommendations</CardTitle>
              <CardDescription>
                Rules ({ads.rulesVersion}), not AI: each states the rule and the numbers it saw.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {ads.recommendations.length ? (
                <ul className="space-y-2 text-sm" aria-label="Ad recommendations">
                  {ads.recommendations.map((r) => (
                    <li key={r.key} className="rounded-md border p-2">
                      <div className="flex items-center gap-2">
                        <Badge variant={r.priority === "high" ? "destructive" : "outline"}>{r.priority}</Badge>
                        <span className="font-medium">{r.title}</span>
                      </div>
                      <p className="text-muted-foreground">{r.reason}</p>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted-foreground">Nothing stands out in the imported data.</p>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Budget changes</CardTitle>
              <CardDescription>
                Proposed by a member, approved by an admin or owner (not the proposer), then applied once.{" "}
                {ads.canExecute
                  ? ""
                  : `No API connection yet, so approved changes end “blocked” and you apply them in the platform. Needed: ${ads.requirements[current.platform] ?? ""}`}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <ChangesList
                orgSlug={orgSlug}
                brandId={brand.id}
                changes={ads.changes}
                currency={current.currency}
                canApprove={can(ctx, "ads:approve")}
              />
              {canWrite && ads.metrics ? (
                <ActionForm
                  action={requestChangeAction.bind(null, orgSlug, brand.id, current.id)}
                  submitLabel="Propose change"
                  resetOnSuccess
                  className="rounded-lg border p-3"
                >
                  <div className="grid gap-3 md:grid-cols-3">
                    <label className="grid gap-1.5 text-sm font-medium">
                      Campaign
                      <select name="campaign" className={box}>
                        {ads.metrics.campaigns.map((c) => (
                          <option key={c.campaign}>{c.campaign}</option>
                        ))}
                      </select>
                    </label>
                    <label className="grid gap-1.5 text-sm font-medium">
                      Current daily budget
                      <Input name="currentDailyBudget" required inputMode="decimal" />
                    </label>
                    <label className="grid gap-1.5 text-sm font-medium">
                      Proposed daily budget
                      <Input name="proposedDailyBudget" required inputMode="decimal" />
                    </label>
                  </div>
                  <label className="grid gap-1.5 text-sm font-medium">
                    Reason
                    <Input name="reason" required minLength={5} maxLength={500} />
                  </label>
                </ActionForm>
              ) : null}
            </CardContent>
          </Card>
        </>
      ) : null}
    </div>
  );
}
