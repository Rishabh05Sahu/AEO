import { getCrawlerAnalytics } from "@acknowleg/domain/crawler-analytics";
import { getLatestCrawlerAccessCheck } from "@acknowleg/domain/crawler-access";
import { getContentGaps, getInventorySchedule, getPageInventory } from "@acknowleg/domain/website";
import { can } from "@acknowleg/tenancy";
import type { Metadata } from "next";
import { loadBrand } from "@/modules/brands/load-brand";
import { runCrawlerAccessCheckAction } from "@/modules/crawler-access/actions";
import { CrawlerAccessCard } from "@/modules/crawler-access/components/crawler-access-card";
import { runPageInventoryAction, setInventoryScheduleAction } from "@/modules/website/actions";
import { ContentGapsCard } from "@/modules/website/components/content-gaps-card";
import { CrawlerActivityCard } from "@/modules/website/components/crawler-activity-card";
import { PageInventoryCard } from "@/modules/website/components/page-inventory-card";

export const metadata: Metadata = { title: "Website" };

export default async function BrandWebsitePage({
  params,
  searchParams,
}: PageProps<"/o/[orgSlug]/brands/[brandId]/website">) {
  const { orgSlug, brandId } = await params;
  const { type } = await searchParams;
  const selectedType = typeof type === "string" ? type : undefined;
  const { ctx, brand } = await loadBrand(orgSlug, brandId);
  const canWrite = can(ctx, "brand:write");
  const [gaps, inventory, schedule, crawlerCheck, crawlerAnalytics] = await Promise.all([
    getContentGaps(ctx, brand.id),
    getPageInventory(ctx, brand.id, { pageType: selectedType }),
    getInventorySchedule(ctx, brand.id),
    getLatestCrawlerAccessCheck(ctx, brand.id),
    getCrawlerAnalytics(ctx, brand.id),
  ]);

  return (
    <div className="space-y-6">
      <ContentGapsCard report={gaps} />
      <PageInventoryCard
        inventory={inventory}
        basePath={`/o/${orgSlug}/brands/${brand.id}/website`}
        selectedType={selectedType}
        runAction={canWrite ? runPageInventoryAction.bind(null, orgSlug, brand.id) : null}
        schedule={schedule}
        scheduleAction={canWrite ? setInventoryScheduleAction.bind(null, orgSlug, brand.id) : null}
      />
      <CrawlerActivityCard orgSlug={orgSlug} brandId={brand.id} analytics={crawlerAnalytics} canWrite={canWrite} />
      <CrawlerAccessCard
        check={crawlerCheck}
        runAction={canWrite ? runCrawlerAccessCheckAction.bind(null, orgSlug, brand.id) : null}
      />
    </div>
  );
}
