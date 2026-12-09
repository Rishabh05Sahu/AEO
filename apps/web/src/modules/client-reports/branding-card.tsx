import { getReportBranding } from "@statwide/domain/client-reports";
import type { TenantContext } from "@statwide/tenancy";
import { ActionForm } from "@/shared/components/action-form";
import { FormField } from "@/shared/components/form-field";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/shared/components/ui/card";
import { updateReportBrandingAction } from "./actions";

/** A17: the white-label look of client report links. */
export async function ReportBrandingCard({ ctx, orgSlug }: { ctx: TenantContext; orgSlug: string }) {
  const b = await getReportBranding(ctx);
  return (
    <Card className="max-w-xl">
      <CardHeader>
        <CardTitle className="text-base">Client report branding</CardTitle>
        <CardDescription>
          Shown on client report links (Brand › Settings) instead of Statwide: your agency name, accent colour and logo.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <ActionForm action={updateReportBrandingAction.bind(null, orgSlug)} submitLabel="Save branding">
          <FormField
            name="name"
            label="Name on reports"
            defaultValue={b.reportName ?? ""}
            placeholder={ctx.organizationName}
            maxLength={80}
          />
          <FormField
            name="color"
            label="Accent colour (hex)"
            defaultValue={b.reportColor ?? ""}
            placeholder="#1a73e8"
            maxLength={7}
          />
          <FormField
            name="logoUrl"
            label="Logo address (https, optional)"
            type="url"
            defaultValue={b.reportLogoUrl ?? ""}
            placeholder="https://youragency.com/logo.png"
            maxLength={500}
          />
        </ActionForm>
      </CardContent>
    </Card>
  );
}
