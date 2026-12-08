import { AdsNav } from "@/modules/ads/components/ads-nav";

export default async function AdsLayout({ children, params }: LayoutProps<"/o/[orgSlug]/brands/[brandId]/ads">) {
  const { orgSlug, brandId } = await params;
  return (
    <div className="space-y-6">
      <AdsNav base={`/o/${orgSlug}/brands/${brandId}/ads`} />
      {children}
    </div>
  );
}
