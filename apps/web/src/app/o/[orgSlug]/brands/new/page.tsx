import { can } from "@acknowleg/tenancy";
import type { Metadata } from "next";
import { forbidden } from "next/navigation";
import { createBrandAction } from "@/modules/brands/actions";
import { BrandForm } from "@/modules/brands/components/brand-form";
import { requireTenant } from "@/server/tenant";
import { PageHeader } from "@/shared/components/page-header";

export const metadata: Metadata = { title: "Add brand" };

export default async function NewBrandPage({ params }: PageProps<"/o/[orgSlug]/brands/new">) {
  const { orgSlug } = await params;
  const ctx = await requireTenant(orgSlug);
  if (!can(ctx, "brand:write")) forbidden();

  return (
    <>
      <PageHeader title="Add brand" description="Register a brand and the domain that represents it." />
      <BrandForm action={createBrandAction.bind(null, orgSlug)} submitLabel="Create brand" />
    </>
  );
}
