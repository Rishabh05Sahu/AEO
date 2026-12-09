import { getSearchDemand } from "@statwide/domain/google";
import { can, type TenantContext } from "@statwide/tenancy";
import { ActionButton } from "@/shared/components/action-button";
import { SelectForm } from "@/shared/components/select-form";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/shared/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/shared/components/ui/table";
import { formatDateTime } from "@/shared/utilities/format";
import { connectGoogleAction, disconnectGoogleAction, selectSiteAction, syncSearchAction } from "./actions";

const n = (v: number) => v.toLocaleString("en-US");
const day = (d: Date) => d.toISOString().slice(0, 10);

/** A6: measured Google search demand behind tracked prompts, from the brand's own Search Console. */
export async function SearchDemandCard({
  ctx,
  orgSlug,
  brandId,
  notice,
}: {
  ctx: TenantContext;
  orgSlug: string;
  brandId: string;
  notice: { google?: string; reason?: string };
}) {
  const data = await getSearchDemand(ctx, brandId);
  const admin = can(ctx, "integration:manage");
  const c = data.connection;
  const withDemand = data.prompts.filter((p) => p.impressions > 0);
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Search demand (Google Search Console)</CardTitle>
        <CardDescription>
          How often Google showed your site for searches matching each tracked prompt: every distinctive word of the
          search appears in the prompt. These are your site&apos;s own impressions, not total market volume. Searches
          naming your brand are counted separately.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        {notice.google === "connected" ? <p role="status">Google connected.</p> : null}
        {notice.google === "failed" ? (
          <p role="alert" className="text-red-600">
            Google was not connected: {notice.reason ?? "unknown reason"}
          </p>
        ) : null}
        {!c ? (
          data.available ? (
            admin ? (
              <ActionButton action={connectGoogleAction.bind(null, orgSlug, brandId, "search")} variant="outline">
                Connect Google Search Console
              </ActionButton>
            ) : (
              <p className="text-muted-foreground">An admin can connect Google Search Console.</p>
            )
          ) : (
            <p className="text-muted-foreground">Google is not configured on this server yet.</p>
          )
        ) : (
          <div className="space-y-2">
            <p>
              {c.connected ? "Connected" : "Disconnected"}
              {c.searchConsoleSite ? (
                <>
                  {" "}
                  · property <code>{c.searchConsoleSite}</code>
                </>
              ) : null}
              {c.lastSyncedAt ? ` · synced ${formatDateTime(c.lastSyncedAt)}` : ""}
              {data.period ? ` · searches ${day(data.period.periodStart)} to ${day(data.period.periodEnd)}` : ""}
            </p>
            {c.statusMessage ? (
              <p
                role={c.status === "failed" ? "alert" : "status"}
                className={c.status === "failed" ? "text-red-600" : ""}
              >
                {c.statusMessage}
              </p>
            ) : null}
            {admin ? (
              <div className="flex flex-wrap items-end gap-2">
                {c.availableSites.length ? (
                  <SelectForm
                    action={selectSiteAction.bind(null, orgSlug, brandId)}
                    name="site"
                    label="Search Console property"
                    options={c.availableSites.map((s) => ({ value: s, label: s }))}
                    defaultValue={c.searchConsoleSite ?? c.availableSites[0]!}
                    submitLabel="Use"
                  />
                ) : null}
                {c.connected && c.searchConsoleSite ? (
                  <ActionButton action={syncSearchAction.bind(null, orgSlug, brandId)} variant="outline">
                    Sync now
                  </ActionButton>
                ) : null}
                {!c.connected ? (
                  <ActionButton action={connectGoogleAction.bind(null, orgSlug, brandId, "search")} variant="outline">
                    Connect again
                  </ActionButton>
                ) : null}
                <ActionButton action={disconnectGoogleAction.bind(null, orgSlug, brandId)} variant="outline">
                  Disconnect
                </ActionButton>
              </div>
            ) : null}
          </div>
        )}
        {data.totalImpressions > 0 ? (
          <>
            <p aria-label="Search demand summary">
              {n(data.totalImpressions)} impressions in the top searches; {n(data.brandedImpressions)} of them for
              searches naming your brand.
            </p>
            {withDemand.length ? (
              <Table aria-label="Search demand by prompt">
                <TableHeader>
                  <TableRow>
                    <TableHead>Prompt</TableHead>
                    <TableHead className="text-right">Impressions</TableHead>
                    <TableHead className="text-right">Clicks</TableHead>
                    <TableHead>Top matching searches</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {withDemand.map((p) => (
                    <TableRow key={p.promptId}>
                      <TableCell className="max-w-80">{p.text}</TableCell>
                      <TableCell className="text-right tabular-nums">{n(p.impressions)}</TableCell>
                      <TableCell className="text-right tabular-nums">{n(p.clicks)}</TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {p.topQueries.map((q) => `${q.query} (${n(q.impressions)})`).join(", ")}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            ) : (
              <p className="text-muted-foreground">No tracked prompt matches a search yet.</p>
            )}
            {data.untracked.length ? (
              <div className="space-y-1">
                <p className="font-medium">Searches no tracked prompt covers</p>
                <p className="text-muted-foreground">Candidates for new prompts, by impressions:</p>
                <ul className="list-disc pl-5" aria-label="Untracked searches">
                  {data.untracked.map((q) => (
                    <li key={q.query}>
                      {q.query} <span className="text-muted-foreground">({n(q.impressions)})</span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </>
        ) : null}
      </CardContent>
    </Card>
  );
}
