import { listBrands } from "@statwide/domain/brands";
import { can } from "@statwide/tenancy";
import { PlusIcon, TagIcon } from "lucide-react";
import type { Metadata, Route } from "next";
import Link from "next/link";
import { BrandTable } from "@/modules/brands/components/brand-table";
import { SettingsFrame } from "@/modules/organizations/components/settings-frame";
import { requireTenant } from "@/server/tenant";
import { EmptyState } from "@/shared/components/empty-state";
import { PageHeader } from "@/shared/components/page-header";
import { Button } from "@/shared/components/ui/button";

export const metadata: Metadata = { title: "Brands" };

export default async function BrandsPage({ params }: PageProps<"/o/[orgSlug]/brands">) {
  const { orgSlug } = await params;
  const ctx = await requireTenant(orgSlug);
  const brands = await listBrands(ctx);
  const newBrandHref = `/o/${orgSlug}/brands/new` as Route;
  const addButton = can(ctx, "brand:write") ? (
    <Button asChild>
      <Link href={newBrandHref}>
        <PlusIcon aria-hidden /> Add brand
      </Link>
    </Button>
  ) : null;

  return (
    <SettingsFrame orgSlug={orgSlug}>
      <PageHeader
        title="Brands"
        description="The brands and products you want AI answer engines to recommend."
        actions={brands.length > 0 ? addButton : null}
      />
      {brands.length === 0 ? (
        <EmptyState
          icon={TagIcon}
          title="No brands yet"
          description="Add your first brand with its primary domain. Competitors, prompts and monitoring attach to brands."
          action={addButton}
        />
      ) : (
        <BrandTable orgSlug={orgSlug} brands={brands} />
      )}
    </SettingsFrame>
  );
}
