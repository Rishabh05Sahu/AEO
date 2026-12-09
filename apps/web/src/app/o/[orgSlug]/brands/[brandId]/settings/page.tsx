import { can } from "@statwide/tenancy";
import type { Metadata } from "next";
import { deleteBrandAction, updateBrandAction } from "@/modules/brands/actions";
import { BrandForm } from "@/modules/brands/components/brand-form";
import { loadBrand } from "@/modules/brands/load-brand";
import { ReportLinksCard } from "@/modules/client-reports/report-links-card";
import { ConfirmActionButton } from "@/shared/components/confirm-action-button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/shared/components/ui/card";

export const metadata: Metadata = { title: "Brand settings" };

export default async function BrandSettingsPage({ params }: PageProps<"/o/[orgSlug]/brands/[brandId]/settings">) {
  const { orgSlug, brandId } = await params;
  const { ctx, brand } = await loadBrand(orgSlug, brandId);
  const canWrite = can(ctx, "brand:write");

  return (
    <>
      <BrandForm
        action={updateBrandAction.bind(null, orgSlug, brand.id)}
        submitLabel="Save changes"
        defaults={brand}
        readOnly={!canWrite}
      />
      {can(ctx, "report:share") ? <ReportLinksCard ctx={ctx} orgSlug={orgSlug} brandId={brand.id} /> : null}
      {canWrite ? (
        <Card className="max-w-xl border-destructive/40">
          <CardHeader>
            <CardTitle className="text-base">Danger zone</CardTitle>
            <CardDescription>
              Deleting a brand removes it and all of its prompts, answers and competitors from this organization.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ConfirmActionButton
              label="Delete brand"
              confirmLabel="Yes, delete"
              question={`Delete ${brand.name}? This cannot be undone.`}
              action={deleteBrandAction.bind(null, orgSlug, brand.id)}
            />
          </CardContent>
        </Card>
      ) : null}
    </>
  );
}
