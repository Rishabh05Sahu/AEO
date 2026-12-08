import {
  connectHubSpotAction,
  disconnectCrmAction,
  setLeadPushAction,
  syncCrmAction,
} from "@/modules/revenue/hubspot-actions";
import { ActionButton } from "@/shared/components/action-button";
import { Badge } from "@/shared/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/shared/components/ui/card";
import { formatDateTime } from "@/shared/utilities/format";

interface Crm {
  hubspotAvailable: boolean;
  hubspot: {
    connected: boolean;
    status: string;
    statusMessage: string | null;
    lastSyncedAt: Date | null;
    accountId: string;
    canWriteContacts: boolean;
    pushLeads: boolean;
  } | null;
}

/** REV-05/06: live HubSpot connection (reads contacts and deals); LEAD-04 optional lead push. */
export function HubSpotCard({ orgSlug, brandId, crm }: { orgSlug: string; brandId: string; crm: Crm }) {
  const connection = crm.hubspot;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          HubSpot
          {connection ? (
            <Badge variant={connection.connected && connection.status === "ok" ? "outline" : "destructive"}>
              {connection.connected ? connection.status : "disconnected"}
            </Badge>
          ) : null}
        </CardTitle>
        <CardDescription>
          Reads contacts (email, create date, lifecycle stage, original source) and deals with their contact; emails are
          hashed during the sync and never stored. Optionally sends new website leads to HubSpot as contacts.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        {!crm.hubspotAvailable ? (
          <p className="text-muted-foreground">HubSpot is not configured on this server (HUBSPOT_CLIENT_ID/SECRET).</p>
        ) : connection?.connected ? (
          <>
            <p role="status">
              Account {connection.accountId}.{" "}
              {connection.lastSyncedAt ? `Last synced ${formatDateTime(connection.lastSyncedAt)}. ` : ""}
              {connection.statusMessage}
            </p>
            <p role="note" aria-label="Lead push">
              {connection.pushLeads
                ? "New leads are sent to HubSpot as contacts (created, or updated by email without blanking fields)."
                : connection.canWriteContacts
                  ? "New leads are not sent to HubSpot."
                  : "To send new leads to HubSpot, connect HubSpot again and approve contact access."}
            </p>
            <div className="flex flex-wrap gap-2">
              {connection.canWriteContacts ? (
                <ActionButton
                  action={setLeadPushAction.bind(null, orgSlug, brandId, !connection.pushLeads)}
                  variant="outline"
                >
                  {connection.pushLeads ? "Stop sending leads" : "Send new leads to HubSpot"}
                </ActionButton>
              ) : (
                <ActionButton action={connectHubSpotAction.bind(null, orgSlug, brandId)} variant="outline">
                  Reconnect for lead push
                </ActionButton>
              )}
              <ActionButton action={syncCrmAction.bind(null, orgSlug, brandId)}>Sync now</ActionButton>
              <ActionButton action={disconnectCrmAction.bind(null, orgSlug, brandId)} variant="outline">
                Disconnect
              </ActionButton>
            </div>
          </>
        ) : (
          <>
            {connection?.statusMessage ? <p className="text-muted-foreground">{connection.statusMessage}</p> : null}
            <ActionButton action={connectHubSpotAction.bind(null, orgSlug, brandId)}>Connect HubSpot</ActionButton>
          </>
        )}
      </CardContent>
    </Card>
  );
}
