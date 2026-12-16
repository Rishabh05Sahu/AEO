import { getSpendConnection, SPEND_LABEL, type SpendPlatform } from "@statwide/domain/ads";
import { can, type TenantContext } from "@statwide/tenancy";
import {
  connectSpendAction,
  disconnectSpendAction,
  linkSpendAccountAction,
  syncSpendAction,
} from "@/modules/ads/spend-actions";
import { ActionButton } from "@/shared/components/action-button";
import { SelectForm } from "@/shared/components/select-form";
import { Badge } from "@/shared/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/shared/components/ui/card";
import { formatDateTime } from "@/shared/utilities/format";

/** C3.1 / C3.4: live spend from Google Ads or LinkedIn Ads instead of report uploads. */
export async function SpendApiCard(props: {
  ctx: TenantContext;
  orgSlug: string;
  brandId: string;
  platform: SpendPlatform;
}) {
  const { ctx, orgSlug, brandId, platform } = props;
  const data = await getSpendConnection(ctx, brandId, platform);
  if (!data.available && !data.connection) return null;
  const label = SPEND_LABEL[platform];
  const admin = can(ctx, "integration:manage");
  const c = data.connection;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          {label} (live)
          {c ? (
            <Badge variant={c.connected && c.status === "ok" ? "outline" : "destructive"}>
              {c.connected ? c.status : "disconnected"}
            </Badge>
          ) : null}
        </CardTitle>
        <CardDescription>
          Daily campaign spend, clicks and conversions for the last 28 days, synced every morning (03:45 UTC) and on
          demand. Read-only. Linked accounts replace report uploads in the Ads tab and in Results.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        {c?.statusMessage ? <p className="text-muted-foreground">{c.statusMessage}</p> : null}
        {c?.listError ? <p className="text-destructive">{c.listError}</p> : null}
        {data.linked.map((a) => (
          <p key={a.id}>
            {a.name} ({a.externalId}, {a.currency})
            {a.lastSyncedAt ? `, synced ${formatDateTime(a.lastSyncedAt)}` : ", waiting for the first sync"}
            {a.syncError ? <span className="text-destructive"> · {a.syncError}</span> : null}
          </p>
        ))}
        {c?.connected && admin && data.linkable.length ? (
          <SelectForm
            action={linkSpendAccountAction.bind(null, orgSlug, brandId, platform)}
            name="account"
            label="Link account"
            options={data.linkable.map((a) => ({ value: a.externalId, label: `${a.name} (${a.currency})` }))}
            defaultValue={data.linkable[0]!.externalId}
            submitLabel="Link"
          />
        ) : null}
        <div className="flex flex-wrap gap-2">
          {c?.connected ? (
            <>
              {data.linked.length ? (
                <ActionButton action={syncSpendAction.bind(null, orgSlug, brandId, platform)} variant="outline">
                  Sync now
                </ActionButton>
              ) : null}
              {admin ? (
                <ActionButton action={disconnectSpendAction.bind(null, orgSlug, brandId, platform)} variant="outline">
                  Disconnect
                </ActionButton>
              ) : null}
            </>
          ) : admin && data.available ? (
            <ActionButton action={connectSpendAction.bind(null, orgSlug, brandId, platform)}>
              Connect {label}
            </ActionButton>
          ) : null}
        </div>
      </CardContent>
    </Card>
  );
}
