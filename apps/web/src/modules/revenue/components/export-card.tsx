import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/shared/components/ui/card";

/** A14: download the daily datasets, or connect a BI tool to them with an export-only API key. */
export function ExportCard({ base, brandId, orgSlug }: { base: string; brandId: string; orgSlug: string }) {
  const appUrl = (process.env.APP_URL ?? "").replace(/\/$/, "");
  const feed = (dataset: string) => `${appUrl}/api/v1/export/${dataset}?brand=${brandId}&days=90&key=YOUR_EXPORT_KEY`;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Export to Looker Studio, Power BI or Sheets</CardTitle>
        <CardDescription>
          Daily rows, ready to chart. <strong>Results</strong>: visits, leads, orders and revenue per day, channel and
          AI assistant. <strong>Visibility</strong>: AI answers collected and how many mention you, per day and engine.
          Up to 365 days (<code>days=</code>).
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        <p className="flex flex-wrap gap-2">
          <a className="rounded-md border px-2 py-0.5" href={`${base}/export/results?days=90`} download>
            Download results (90 days)
          </a>
          <a className="rounded-md border px-2 py-0.5" href={`${base}/export/visibility?days=90`} download>
            Download visibility (90 days)
          </a>
        </p>
        <p>
          For a live connection, create an API key with only the <strong>BI export</strong> scope (
          <a className="underline" href={`/o/${orgSlug}/settings/api-keys`}>
            Settings › API keys
          </a>
          ). In Google Sheets, then chart it in Looker Studio:
        </p>
        <pre className="overflow-x-auto rounded-md bg-muted p-3 text-xs" aria-label="Google Sheets formula">
          {`=IMPORTDATA("${feed("results")}")`}
        </pre>
        <p className="text-muted-foreground">
          Power BI: Get data › Web with the same address, or send the key as <code>Authorization: Bearer</code> and
          leave <code>key=</code> out. Treat the address like a password: anyone with it can read these numbers until
          you revoke the key.
        </p>
      </CardContent>
    </Card>
  );
}
