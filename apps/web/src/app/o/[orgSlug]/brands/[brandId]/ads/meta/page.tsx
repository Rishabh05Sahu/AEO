import { getMetaOverview } from "@statwide/domain/meta";
import { can } from "@statwide/tenancy";
import type { Metadata, Route } from "next";
import Link from "next/link";
import { forbidden } from "next/navigation";
import {
  connectLeadPageAction,
  connectMetaAction,
  createAiVisitorAudienceAction,
  disconnectMetaAction,
  linkMetaAccountAction,
  setCapiAction,
  syncAudienceAction,
  syncMetaAction,
} from "@/modules/ads/meta-actions";
import { loadBrand } from "@/modules/brands/load-brand";
import { ActionButton } from "@/shared/components/action-button";
import { ActionForm } from "@/shared/components/action-form";
import { FormField } from "@/shared/components/form-field";
import { Badge } from "@/shared/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/shared/components/ui/card";
import { formatDateTime } from "@/shared/utilities/format";

export const metadata: Metadata = { title: "Meta Ads" };
const box = "h-9 rounded-md border border-input bg-transparent px-2 text-sm";

export default async function MetaPage({ params, searchParams }: PageProps<"/o/[orgSlug]/brands/[brandId]/ads/meta">) {
  const { orgSlug, brandId } = await params;
  const { ctx, brand } = await loadBrand(orgSlug, brandId);
  if (!can(ctx, "ads:write")) forbidden();
  const query = await searchParams;
  const data = await getMetaOverview(ctx, brand.id);
  const admin = can(ctx, "integration:manage");
  const dataAdmin = can(ctx, "revenue:manage");
  const c = data.connection;
  const linkedIds = new Set(data.linked.map((a) => a.externalId));

  return (
    <div className="space-y-6">
      <Link href={`/o/${orgSlug}/brands/${brand.id}/ads` as Route} className="text-sm underline">
        ← Ads
      </Link>
      {query.meta === "connected" ? (
        <p role="status" className="rounded-md border border-emerald-500 p-3 text-sm">
          Meta connected. Link an ad account below.
        </p>
      ) : null}
      {query.meta === "failed" ? (
        <p role="alert" className="rounded-md border border-red-500 p-3 text-sm">
          Meta was not connected:{" "}
          {typeof query.reason === "string" ? query.reason : "the connection could not be verified"}.
        </p>
      ) : null}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            Meta (Facebook and Instagram ads)
            {c ? <Badge variant={c.status === "ok" ? "outline" : "destructive"}>{c.status}</Badge> : null}
          </CardTitle>
          <CardDescription>
            Daily spend sync, approved budget changes, conversion events, Lead Ads and an audience of AI-sourced leads.
            Each needs permissions your Meta app must have approved in Meta App Review.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3 text-sm">
          {!data.available ? (
            <p className="text-muted-foreground">
              Meta is not configured on this server (META_APP_ID and META_APP_SECRET).
            </p>
          ) : !c ? (
            admin ? (
              <ActionButton action={connectMetaAction.bind(null, orgSlug, brand.id)}>Connect Meta</ActionButton>
            ) : (
              <p className="text-muted-foreground">An admin needs to connect Meta.</p>
            )
          ) : (
            <>
              <p role="note">
                {c.statusMessage}. Permissions granted: {c.scopes.join(", ") || "none"}.
              </p>
              {data.error ? <p className="text-destructive">{data.error}</p> : null}
              <div className="flex flex-wrap gap-2">
                <ActionButton action={syncMetaAction.bind(null, orgSlug, brand.id)}>Sync spend now</ActionButton>
                {admin ? (
                  <>
                    <ActionButton action={connectMetaAction.bind(null, orgSlug, brand.id)} variant="outline">
                      Reconnect
                    </ActionButton>
                    <ActionButton action={disconnectMetaAction.bind(null, orgSlug, brand.id)} variant="outline">
                      Disconnect
                    </ActionButton>
                  </>
                ) : null}
              </div>
            </>
          )}
        </CardContent>
      </Card>

      {c ? (
        <>
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Ad accounts</CardTitle>
              <CardDescription>
                Linked accounts sync campaign spend, clicks and conversions for the last 28 days, daily at 03:30 UTC.
                Their approved budget changes are applied to the campaign of the same name.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-2 text-sm">
              {data.linked.map((a) => (
                <p key={a.id} aria-label={`Linked ${a.name}`}>
                  <strong>{a.name}</strong> ({a.externalId}, {a.currency}) ·{" "}
                  {a.lastSyncedAt ? `synced ${formatDateTime(a.lastSyncedAt)}` : "not synced yet"}
                  {a.syncError ? <span className="text-destructive"> · {a.syncError}</span> : null}
                </p>
              ))}
              {admin
                ? data.adAccounts
                    .filter((a) => !linkedIds.has(a.id))
                    .map((a) => (
                      <div key={a.id} className="flex items-center gap-2">
                        <span>
                          {a.name ?? a.id} ({a.id}, {a.currency})
                        </span>
                        <ActionButton
                          action={linkMetaAccountAction.bind(null, orgSlug, brand.id, a.id)}
                          variant="outline"
                        >
                          Link
                        </ActionButton>
                      </div>
                    ))
                : null}
              {data.linked.length === 0 && data.adAccounts.length === 0 ? (
                <p className="text-muted-foreground">This Meta user has no ad accounts.</p>
              ) : null}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Conversions API</CardTitle>
              <CardDescription>
                Sends “Lead” when a website lead arrives, and CRM events when you mark a lead qualified or won, to your
                pixel (dataset). Only hashed email, phone and name are sent. You are responsible for consent on your
                site.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {dataAdmin ? (
                <ActionForm action={setCapiAction.bind(null, orgSlug, brand.id)} submitLabel="Save">
                  <label className="flex items-center gap-2 text-sm">
                    <input type="checkbox" name="enabled" defaultChecked={c.capiEnabled} /> Send lead events to Meta
                  </label>
                  <FormField
                    name="pixelId"
                    label="Pixel (dataset) id"
                    defaultValue={c.pixelId ?? ""}
                    inputMode="numeric"
                  />
                  <FormField
                    name="testCode"
                    label="Test event code (optional, from Events Manager)"
                    defaultValue={c.capiTestCode ?? ""}
                  />
                </ActionForm>
              ) : (
                <p className="text-sm">Conversions API is {c.capiEnabled ? "on" : "off"}.</p>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Lead Ads</CardTitle>
              <CardDescription>
                Lead forms submitted on Facebook and Instagram arrive in Revenue › Leads as paid leads, with sales
                alerts and HubSpot push like website leads.
              </CardDescription>
            </CardHeader>
            <CardContent className="text-sm">
              {c.leadPageId ? <p className="mb-2">Receiving leads from {c.leadPageName ?? c.leadPageId}.</p> : null}
              {dataAdmin && data.pages.length ? (
                <ActionForm
                  action={connectLeadPageAction.bind(null, orgSlug, brand.id)}
                  submitLabel="Receive leads from this page"
                >
                  <label className="grid gap-1">
                    Facebook page
                    <select name="pageId" className={box} defaultValue={c.leadPageId ?? data.pages[0]?.id}>
                      {data.pages.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  </label>
                </ActionForm>
              ) : !c.leadPageId ? (
                <p className="text-muted-foreground">No Facebook pages available for this Meta user.</p>
              ) : null}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Audience of AI-sourced leads</CardTitle>
              <CardDescription>
                A customer-list custom audience on your first linked ad account, rebuilt from leads whose visit came
                from (or followed) an AI assistant. Use it to retarget them or build lookalikes. Only hashed emails are
                sent; deleted leads drop out on the next sync. Accept Meta&apos;s Custom Audience terms in Ads Manager
                first.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-2 text-sm">
              {c.audienceSyncedAt ? (
                <p>
                  Last synced {formatDateTime(c.audienceSyncedAt)} with {c.audienceSize ?? 0} leads (audience{" "}
                  {c.audienceId}).
                </p>
              ) : null}
              {dataAdmin ? (
                <ActionButton action={syncAudienceAction.bind(null, orgSlug, brand.id)} variant="outline">
                  Sync audience now
                </ActionButton>
              ) : null}
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Retarget AI-assistant visitors</CardTitle>
              <CardDescription>
                A website audience of people who came from ChatGPT, Perplexity, Gemini or another AI assistant in the
                last 30 days and did not buy. Add <code>data-meta-retarget</code> to the tracking script tag: on those
                visits it fires the pixel event <code>AIAssistantVisit</code> on your own Meta pixel (not under Do Not
                Track). Purchases are excluded through your pixel&apos;s Purchase event. Uses the pixel id set above.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-2 text-sm">
              {c.aiVisitorAudienceId ? (
                <p>Audience {c.aiVisitorAudienceId} exists in Meta; use it in your ad sets.</p>
              ) : dataAdmin ? (
                <ActionButton action={createAiVisitorAudienceAction.bind(null, orgSlug, brand.id)} variant="outline">
                  Create audience in Meta
                </ActionButton>
              ) : (
                <p className="text-muted-foreground">Not created yet.</p>
              )}
            </CardContent>
          </Card>
        </>
      ) : null}
    </div>
  );
}
