import { updateRoutingAction } from "@/modules/revenue/lead-actions";
import { ActionForm } from "@/shared/components/action-form";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/shared/components/ui/card";

/** C2.4: round-robin routing of new website leads to chosen members. */
export function RoutingCard({
  orgSlug,
  brandId,
  site,
  owners,
  canManage,
}: {
  orgSlug: string;
  brandId: string;
  site: { routingEnabled: boolean; routingUserIds: string[] } | null;
  owners: { id: string; name: string; email: string }[];
  canManage: boolean;
}) {
  const chosen = new Set(site?.routingUserIds ?? []);
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Lead routing</CardTitle>
        <CardDescription>
          Hand each new website lead to the next person in turn. The owner gets the lead email instead of everyone, and
          sees it under My leads. Only members who can see revenue can own leads; people who lose access are skipped.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        {!site ? (
          <p className="text-muted-foreground">Set up the tracking script on the Attribution tab first.</p>
        ) : canManage ? (
          <ActionForm action={updateRoutingAction.bind(null, orgSlug, brandId)} submitLabel="Save">
            <label className="flex items-center gap-2">
              <input type="checkbox" name="enabled" defaultChecked={site.routingEnabled} />
              Route new leads round-robin
            </label>
            <fieldset className="grid gap-1">
              <legend className="mb-1 font-medium">Between</legend>
              {owners.map((o) => (
                <label key={o.id} className="flex items-center gap-2">
                  <input type="checkbox" name="userIds" value={o.id} defaultChecked={chosen.has(o.id)} />
                  {o.name} <span className="text-muted-foreground">{o.email}</span>
                </label>
              ))}
            </fieldset>
          </ActionForm>
        ) : (
          <p>Lead routing is {site.routingEnabled ? `on, between ${site.routingUserIds.length} people` : "off"}.</p>
        )}
      </CardContent>
    </Card>
  );
}
