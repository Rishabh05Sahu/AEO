import { CRM_LABEL, type OAuthCrm } from "@statwide/domain/revenue";
import { connectCrmAction, disconnectOAuthCrmAction, syncOAuthCrmAction } from "@/modules/revenue/crm-actions";
import { ActionButton } from "@/shared/components/action-button";
import { Badge } from "@/shared/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/shared/components/ui/card";
import { formatDateTime } from "@/shared/utilities/format";

interface OAuthCrmRow {
  provider: OAuthCrm;
  available: boolean;
  connection: {
    connected: boolean;
    status: string;
    statusMessage: string | null;
    lastSyncedAt: Date | null;
    accountId: string;
  } | null;
}

/** C3.2: Salesforce and Zoho CRM, read-only (leads, contacts, deals), next to HubSpot. */
export function CrmOAuthCards({ orgSlug, brandId, rows }: { orgSlug: string; brandId: string; rows: OAuthCrmRow[] }) {
  return rows
    .filter((r) => r.available || r.connection)
    .map(({ provider, connection, available }) => {
      const label = CRM_LABEL[provider];
      return (
        <Card key={provider}>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              {label}
              {connection ? (
                <Badge variant={connection.connected && connection.status === "ok" ? "outline" : "destructive"}>
                  {connection.connected ? connection.status : "disconnected"}
                </Badge>
              ) : null}
            </CardTitle>
            <CardDescription>
              Reads leads, contacts (email, created date, lead source) and{" "}
              {provider === "salesforce" ? "opportunities with their contact roles" : "deals with their contact"};
              emails are hashed with the site key and never stored. Open leads count as leads, contacts as qualified;
              won {provider === "salesforce" ? "opportunities" : "deals"} make customers. Synced daily or on demand.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            {connection ? (
              <p>
                Account {connection.accountId}
                {connection.lastSyncedAt ? `, last synced ${formatDateTime(connection.lastSyncedAt)}` : ""}.{" "}
                {connection.statusMessage}
              </p>
            ) : null}
            <div className="flex flex-wrap gap-2">
              {connection?.connected ? (
                <>
                  <ActionButton action={syncOAuthCrmAction.bind(null, orgSlug, brandId, provider)} variant="outline">
                    Sync now
                  </ActionButton>
                  <ActionButton
                    action={disconnectOAuthCrmAction.bind(null, orgSlug, brandId, provider)}
                    variant="outline"
                  >
                    Disconnect
                  </ActionButton>
                </>
              ) : available ? (
                <ActionButton action={connectCrmAction.bind(null, orgSlug, brandId, provider)}>
                  Connect {label}
                </ActionButton>
              ) : null}
            </div>
          </CardContent>
        </Card>
      );
    });
}
