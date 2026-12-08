import { AD_CREATIVE_PLATFORMS } from "@acknowleg/answer-engines";
import { CREATIVE_PLATFORM_LABEL, listContextAds, listCreativeSets } from "@acknowleg/domain/ads";
import { can } from "@acknowleg/tenancy";
import type { Metadata, Route } from "next";
import Link from "next/link";
import { loadBrand } from "@/modules/brands/load-brand";
import { requestCreativesAction } from "@/modules/ads/research-actions";
import { ActionForm } from "@/shared/components/action-form";
import { AutoRefresh } from "@/shared/components/auto-refresh";
import { Badge } from "@/shared/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/shared/components/ui/card";
import { Input } from "@/shared/components/ui/input";
import { formatDateTime } from "@/shared/utilities/format";

export const metadata: Metadata = { title: "AI ad copy" };
const box = "h-9 rounded-md border border-input bg-transparent px-2 text-sm font-normal";

export default async function CreativesPage({ params }: PageProps<"/o/[orgSlug]/brands/[brandId]/ads/creatives">) {
  const { orgSlug, brandId } = await params;
  const { ctx, brand } = await loadBrand(orgSlug, brandId);
  const [data, contextAds] = await Promise.all([listCreativeSets(ctx, brand.id), listContextAds(ctx, brand.id)]);
  const base = `/o/${orgSlug}/brands/${brand.id}/ads/creatives`;
  const pending = data.sets.some((s) => s.status === "pending");

  return (
    <div className="space-y-6">
      {pending ? <AutoRefresh /> : null}
      {can(ctx, "ads:write") ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">New ad copy</CardTitle>
            <CardDescription>
              AI drafts for Meta, Google Search or LinkedIn, written only from {brand.name}&apos;s claims (FactCheck),
              its description and the landing page. Code then checks each platform&apos;s character limits, flags
              numbers that are not in the evidence and risky wording, and removes anything that copies a competitor ad.
              Drafts are never sent to an ad platform.
              {data.available ? "" : " No AI model is configured, so drafts cannot be written yet."}
            </CardDescription>
          </CardHeader>
          <CardContent>
            {data.available ? (
              <ActionForm
                action={requestCreativesAction.bind(null, orgSlug, brand.id)}
                submitLabel="Write drafts"
                className="max-w-2xl"
              >
                <label className="grid gap-1.5 text-sm font-medium">
                  Platform
                  <select name="platform" className={box}>
                    {AD_CREATIVE_PLATFORMS.map((p) => (
                      <option key={p} value={p}>
                        {CREATIVE_PLATFORM_LABEL[p]}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="grid gap-1.5 text-sm font-medium">
                  Objective
                  <Input
                    name="objective"
                    required
                    minLength={3}
                    maxLength={300}
                    placeholder="Book demos for the analytics plan"
                  />
                </label>
                <label className="grid gap-1.5 text-sm font-medium">
                  Audience
                  <Input
                    name="audience"
                    required
                    minLength={3}
                    maxLength={300}
                    placeholder="Heads of marketing at B2B SaaS companies"
                  />
                </label>
                <div className="grid gap-3 md:grid-cols-2">
                  <label className="grid gap-1.5 text-sm font-medium">
                    Offer (optional)
                    <Input name="offer" maxLength={300} placeholder="14-day free trial" />
                  </label>
                  <label className="grid gap-1.5 text-sm font-medium">
                    Tone (optional)
                    <Input name="tone" maxLength={100} placeholder="Direct, friendly" />
                  </label>
                </div>
                <label className="grid gap-1.5 text-sm font-medium">
                  Landing page on {brand.domain} (optional)
                  <Input name="landingUrl" type="url" maxLength={2000} placeholder={`https://${brand.domain}/`} />
                </label>
                {contextAds.length ? (
                  <fieldset className="space-y-1.5">
                    <legend className="text-sm font-medium">
                      Competitor ads to stand apart from (optional, up to 5; never copied)
                    </legend>
                    <div className="max-h-48 space-y-1 overflow-y-auto rounded-md border p-2 text-sm">
                      {contextAds.map((ad) => (
                        <label key={ad.id} className="flex items-start gap-2">
                          <input type="checkbox" name="competitorAdIds" value={ad.id} className="mt-1" />
                          <span>
                            <span className="font-medium">{ad.competitor}:</span> {ad.excerpt || "(no text)"}
                          </span>
                        </label>
                      ))}
                    </div>
                  </fieldset>
                ) : null}
              </ActionForm>
            ) : null}
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Drafts</CardTitle>
        </CardHeader>
        <CardContent>
          {data.sets.length === 0 ? (
            <p className="text-sm text-muted-foreground">No drafts yet.</p>
          ) : (
            <ul className="divide-y rounded-lg border text-sm" aria-label="Ad copy drafts">
              {data.sets.map((s) => (
                <li key={s.id} className="flex flex-wrap items-center gap-2 p-2">
                  <Badge variant={s.status === "failed" ? "destructive" : "outline"}>
                    {s.status.replace("_", " ")}
                  </Badge>
                  <Link className="font-medium underline" href={`${base}/${s.id}` as Route}>
                    {CREATIVE_PLATFORM_LABEL[s.platform as keyof typeof CREATIVE_PLATFORM_LABEL] ?? s.platform}:{" "}
                    {s.objective}
                  </Link>
                  <span className="text-muted-foreground">
                    {s.variants} variants · {s.approved} approved · {formatDateTime(s.createdAt)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
