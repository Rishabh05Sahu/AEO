import { BrandHeader } from "@/modules/brands/components/brand-header";
import { loadBrand } from "@/modules/brands/load-brand";

export default async function BrandLayout({ children, params }: LayoutProps<"/o/[orgSlug]/brands/[brandId]">) {
  const { orgSlug, brandId } = await params;
  const { brand } = await loadBrand(orgSlug, brandId);

  return (
    <>
      <BrandHeader orgSlug={orgSlug} brand={{ id: brand.id, name: brand.name, domain: brand.domain }} />
      {children}
    </>
  );
}
