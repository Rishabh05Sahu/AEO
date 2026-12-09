import { getGa4Comparison } from "@statwide/domain/google";
import { can, type TenantContext } from "@statwide/tenancy";
import { ActionButton } from "@/shared/components/action-button";
import { SelectForm } from "@/shared/components/select-form";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/shared/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/shared/components/ui/table";
import { formatDateTime } from "@/shared/utilities/format";
import { connectGoogleAction, selectGa4Action, syncGa4Action } from "./actions";

const n = (v: number) => Math.round(v).toLocaleString("en-US");
const day = (d: Date) => d.toISOString().slice(0, 10);

/** A13: GA4 sessions and key events from AI assistants, next to our own tracked visits. */
export async function Ga4Card({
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
  const data = await getGa4Comparison(ctx, brandId);
  const admin = can(ctx, "integration:manage");
  const c = data.connection;
  const ready = c?.connected && c.analyticsGranted;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Google Analytics 4: AI traffic</CardTitle>
        <CardDescription>
          GA4 sessions and key events from AI assistants (session source classified with the same rules as our
          tracking), next to the visits our script recorded on the same days. Two independent measurements, shown side
          by side; differences come from consent banners, ad blockers and how each tool splits sessions.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        {notice.google === "connected" ? <p role="status">Google Analytics connected.</p> : null}
        {notice.google === "failed" ? (
          <p role="alert" className="text-red-600">
            Google Analytics was not connected: {notice.reason ?? "unknown reason"}
          </p>
        ) : null}
        {!data.available ? (
          <p className="text-muted-foreground">Google is not configured on this server yet.</p>
        ) : !ready ? (
          admin ? (
            <ActionButton action={connectGoogleAction.bind(null, orgSlug, brandId, "analytics")} variant="outline">
              Connect Google Analytics 4
            </ActionButton>
          ) : (
            <p className="text-muted-foreground">An admin can connect Google Analytics 4.</p>
          )
        ) : (
          <div className="space-y-2">
            <p>
              Property{" "}
              <code>{c.ga4Properties.find((p) => p.id === c.ga4Property)?.name ?? c.ga4Property ?? "not chosen"}</code>
              {c.ga4SyncedAt ? ` · synced ${formatDateTime(c.ga4SyncedAt)}` : ""}
              {data.range ? ` · ${day(data.range.from)} to ${day(data.range.to)}` : ""}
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
                {c.ga4Properties.length ? (
                  <SelectForm
                    action={selectGa4Action.bind(null, orgSlug, brandId)}
                    name="property"
                    label="GA4 property"
                    options={c.ga4Properties.map((p) => ({ value: p.id, label: p.name }))}
                    defaultValue={c.ga4Property ?? c.ga4Properties[0]!.id}
                    submitLabel="Use"
                  />
                ) : null}
                {c.ga4Property ? (
                  <ActionButton action={syncGa4Action.bind(null, orgSlug, brandId)} variant="outline">
                    Sync now
                  </ActionButton>
                ) : null}
              </div>
            ) : null}
          </div>
        )}
        {data.totals.sessions > 0 ? (
          <>
            <p aria-label="GA4 AI summary">
              <strong>{n(data.totals.aiSessions)}</strong> of {n(data.totals.sessions)} GA4 sessions came from AI
              assistants
              {data.totals.aiShare !== null ? ` (${(data.totals.aiShare * 100).toFixed(1)}%)` : ""}.
            </p>
            {data.assistants.length ? (
              <Table aria-label="GA4 AI traffic by assistant">
                <TableHeader>
                  <TableRow>
                    <TableHead>Assistant</TableHead>
                    <TableHead className="text-right">GA4 sessions</TableHead>
                    <TableHead className="text-right">GA4 key events</TableHead>
                    <TableHead className="text-right">Tracked visits</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.assistants.map((a) => (
                    <TableRow key={a.assistant}>
                      <TableCell className="font-medium">{a.assistant}</TableCell>
                      <TableCell className="text-right tabular-nums">{n(a.ga4Sessions)}</TableCell>
                      <TableCell className="text-right tabular-nums">{n(a.ga4KeyEvents)}</TableCell>
                      <TableCell className="text-right tabular-nums">
                        {data.tracking ? n(a.trackedVisits) : "—"}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            ) : null}
          </>
        ) : null}
      </CardContent>
    </Card>
  );
}
