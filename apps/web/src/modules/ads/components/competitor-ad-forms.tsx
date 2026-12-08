import { COMPETITOR_AD_PLATFORM_LABEL, COMPETITOR_AD_PLATFORMS, EU_UK_COUNTRIES } from "@acknowleg/domain/ads";
import { saveAdSourceAction, saveManualAdAction, syncAdsAction } from "@/modules/ads/research-actions";
import { ActionButton } from "@/shared/components/action-button";
import { ActionForm } from "@/shared/components/action-form";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/shared/components/ui/card";
import { Input } from "@/shared/components/ui/input";
import { formatDateTime } from "@/shared/utilities/format";

const box = "h-9 rounded-md border border-input bg-transparent px-2 text-sm font-normal";
const field = "grid gap-1.5 text-sm font-medium";

interface Target {
  orgSlug: string;
  brandId: string;
  competitorId: string;
}

/** ADV-08: an ad copied by hand from a public ad library, for any market. */
export function ManualAdCard({ orgSlug, brandId, competitorId }: Target) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Save an ad</CardTitle>
        <CardDescription>
          Copy what you see in a public ad library. A screenshot is optional (PNG, JPEG or WebP, up to 5 MB).
        </CardDescription>
      </CardHeader>
      <CardContent>
        <ActionForm
          action={saveManualAdAction.bind(null, orgSlug, brandId, competitorId)}
          submitLabel="Save ad"
          resetOnSuccess
          className="max-w-2xl"
        >
          <div className="grid gap-3 md:grid-cols-2">
            <label className={field}>
              Platform
              <select name="platform" className={box}>
                {COMPETITOR_AD_PLATFORMS.map((p) => (
                  <option key={p} value={p}>
                    {COMPETITOR_AD_PLATFORM_LABEL[p]}
                  </option>
                ))}
              </select>
            </label>
            <label className={field}>
              Country seen in (optional)
              <Input name="country" maxLength={2} placeholder="IN" />
            </label>
          </div>
          <label className={field}>
            Headline
            <Input name="headline" maxLength={300} />
          </label>
          <label className={field}>
            Ad text
            <textarea name="body" maxLength={3000} rows={3} className="rounded-md border p-2 text-sm font-normal" />
          </label>
          <label className={field}>
            Landing page (optional)
            <Input name="linkUrl" type="url" maxLength={2000} placeholder="https://" />
          </label>
          <label className={field}>
            Notes (optional)
            <Input name="notes" maxLength={1000} />
          </label>
          <label className={field}>
            Screenshot (optional)
            <input
              type="file"
              name="screenshot"
              accept="image/png,image/jpeg,image/webp"
              className="text-sm font-normal"
            />
          </label>
        </ActionForm>
      </CardContent>
    </Card>
  );
}

interface Source {
  pageIds: string[];
  countries: string[];
  lastStatus: string | null;
  lastSyncAt: Date | null;
}

/** ADV-08: the Meta Ad Library settings for a competitor (EU/UK delivery only). */
export function AdSourceCard({
  orgSlug,
  brandId,
  competitorId,
  source,
  libraryConfigured,
  canWrite,
}: Target & { source: Source | null; libraryConfigured: boolean; canWrite: boolean }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Meta Ad Library (EU and UK)</CardTitle>
        <CardDescription>
          Collected daily through Meta&apos;s official API, which returns commercial ads only when they were shown in
          the EU or UK.{" "}
          {libraryConfigured
            ? ""
            : "The API is not configured on this server (META_AD_LIBRARY_ACCESS_TOKEN), so nothing is collected yet."}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {source ? (
          <p className="text-sm">
            Pages {source.pageIds.join(", ")} · {source.countries.join(", ")} ·{" "}
            {source.lastStatus ?? "waiting for the first sync"}
            {source.lastSyncAt ? ` (${formatDateTime(source.lastSyncAt)})` : ""}
          </p>
        ) : null}
        {canWrite ? (
          <div className="space-y-3">
            <ActionForm
              action={saveAdSourceAction.bind(null, orgSlug, brandId, competitorId)}
              submitLabel={source ? "Update" : "Start collecting"}
              className="max-w-2xl"
            >
              <label className={field}>
                Facebook page id(s)
                <Input
                  name="pageIds"
                  required
                  defaultValue={source?.pageIds.join(", ") ?? ""}
                  placeholder="123456789 or an Ad Library link with view_all_page_id="
                />
                <span className="text-xs font-normal text-muted-foreground">
                  Open the competitor in the Meta Ad Library and copy the number after view_all_page_id= in the address
                  bar.
                </span>
              </label>
              <fieldset className="space-y-1.5">
                <legend className="text-sm font-medium">Countries the ads were shown in</legend>
                <div className="flex flex-wrap gap-x-3 gap-y-1 text-sm">
                  {EU_UK_COUNTRIES.map((code) => (
                    <label key={code} className="inline-flex items-center gap-1">
                      <input
                        type="checkbox"
                        name="countries"
                        value={code}
                        defaultChecked={source ? source.countries.includes(code) : code === "GB"}
                      />
                      {code}
                    </label>
                  ))}
                </div>
              </fieldset>
            </ActionForm>
            {source && libraryConfigured ? (
              <ActionButton
                size="sm"
                variant="outline"
                action={syncAdsAction.bind(null, orgSlug, brandId, competitorId)}
              >
                Sync now
              </ActionButton>
            ) : null}
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
