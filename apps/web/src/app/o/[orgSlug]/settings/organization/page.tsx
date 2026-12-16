import { can } from "@statwide/tenancy";
import type { Metadata } from "next";
import { ReportBrandingCard } from "@/modules/client-reports/branding-card";
import { ReportDomainCard } from "@/modules/client-reports/domain-card";
import { deleteOrganizationAction, updateOrganizationAction } from "@/modules/organizations/actions";
import { DataAndDeletion } from "@/modules/organizations/components/data-and-deletion";
import { OrganizationSettingsForm } from "@/modules/organizations/components/organization-settings-form";
import { requireTenant } from "@/server/tenant";
import { PageHeader } from "@/shared/components/page-header";

export const metadata: Metadata = { title: "Organization settings" };

export default async function OrganizationSettingsPage({ params }: PageProps<"/o/[orgSlug]/settings/organization">) {
  const { orgSlug } = await params;
  const ctx = await requireTenant(orgSlug);

  return (
    <>
      <PageHeader title="Organization" description="General settings for this organization." />
      <OrganizationSettingsForm
        action={updateOrganizationAction.bind(null, orgSlug)}
        name={ctx.organizationName}
        slug={ctx.organizationSlug}
        readOnly={!can(ctx, "org:update")}
      />
      {can(ctx, "report:share") ? <ReportBrandingCard ctx={ctx} orgSlug={orgSlug} /> : null}
      {can(ctx, "report:share") ? <ReportDomainCard ctx={ctx} orgSlug={orgSlug} /> : null}
      {can(ctx, "org:delete") ? (
        <DataAndDeletion
          orgSlug={orgSlug}
          organizationName={ctx.organizationName}
          deleteAction={deleteOrganizationAction.bind(null, orgSlug)}
        />
      ) : null}
    </>
  );
}
