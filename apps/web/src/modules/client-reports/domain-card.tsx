import { appHost, getReportDomain } from "@statwide/domain/client-reports";
import type { TenantContext } from "@statwide/tenancy";
import { ActionButton } from "@/shared/components/action-button";
import { ActionForm } from "@/shared/components/action-form";
import { FormField } from "@/shared/components/form-field";
import { Badge } from "@/shared/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/shared/components/ui/card";
import { removeReportDomainAction, setReportDomainAction, verifyReportDomainAction } from "./actions";

/** A17: client report links on the agency's own domain, e.g. reports.agency.com/r/… */
export async function ReportDomainCard({ ctx, orgSlug }: { ctx: TenantContext; orgSlug: string }) {
  const current = await getReportDomain(ctx);
  const target = appHost() || "this app's domain";
  return (
    <Card className="max-w-3xl">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          Report domain
          {current ? (
            <Badge variant={current.verifiedAt ? "outline" : "destructive"}>
              {current.verifiedAt ? "verified" : "not verified"}
            </Badge>
          ) : null}
        </CardTitle>
        <CardDescription>
          Serve client report links on your own subdomain. Add a CNAME record from it to <code>{target}</code>, then
          verify. Only report pages are served there, only your organization&apos;s links work, and the certificate is
          issued automatically once verified. Scheduled report emails then use it too.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        <ActionForm action={setReportDomainAction.bind(null, orgSlug)} submitLabel="Save" className="max-w-md">
          <FormField
            name="domain"
            label="Subdomain"
            defaultValue={current?.domain ?? ""}
            placeholder="reports.youragency.com"
            required
          />
        </ActionForm>
        {current ? (
          <div className="flex flex-wrap gap-2">
            {current.verifiedAt ? null : (
              <ActionButton action={verifyReportDomainAction.bind(null, orgSlug)} variant="outline">
                Verify DNS
              </ActionButton>
            )}
            <ActionButton action={removeReportDomainAction.bind(null, orgSlug)} variant="outline">
              Remove
            </ActionButton>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
