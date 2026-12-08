import { BrandTabs } from "@/modules/brands/components/brand-tabs";
import { loadBrand } from "@/modules/brands/load-brand";
import { PageHeader } from "@/shared/components/page-header";

export default async function BrandLayout({ children, params }: LayoutProps<"/o/[orgSlug]/brands/[brandId]">) {
  const { orgSlug, brandId } = await params;
  const { brand } = await loadBrand(orgSlug, brandId);

  return (
    <>
      <PageHeader title={brand.name} description={brand.domain} />
      <BrandTabs basePath={`/o/${orgSlug}/brands/${brand.id}`} />
      {children}
    </>
  );
}
