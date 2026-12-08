import { withTenant } from "@acknowleg/db";
import { safeFetch } from "@acknowleg/http";
import { NonRetryableJobError, registerJob } from "@acknowleg/jobs";
import { getStorage, tenantKey } from "@acknowleg/storage";
import { classifyPage, type PageType } from "./classify-page";
import { CRAWL_LIMITS, crawlSitemaps, type FileFetcher } from "./crawl-sitemaps";
import { getWebsiteFetcherOverride } from "./fetcher-override";
import { upsertPages, type PageRow } from "./page.repository";
import { pageInventoryJob, type PageInventoryOutput } from "./page-inventory.schema";

const defaultFetcher: FileFetcher = (url) => safeFetch(url, { maxBytes: CRAWL_LIMITS.maxFileBytes, timeoutMs: 20_000 });

/** Lists a brand's pages from its XML sitemaps and classifies each one by URL. */
export const pageInventoryRegistration = registerJob(pageInventoryJob, async (ctx): Promise<PageInventoryOutput> => {
  const { organizationId, jobRunId, input } = ctx;
  const brand = await withTenant(organizationId, (tx) =>
    tx.brand.findFirst({ where: { id: input.brandId, organizationId }, select: { id: true, domain: true } }),
  );
  if (!brand) throw new NonRetryableJobError("Brand no longer exists");

  const crawl = await crawlSitemaps(brand.domain, getWebsiteFetcherOverride() ?? defaultFetcher);
  if (!crawl.files.some((file) => file.kind === "urlset" || file.kind === "index")) {
    // Fail instead of recording an empty inventory: a temporary 404 must not look like
    // every page was removed. The previous inventory stays visible.
    const tried = crawl.files.map((file) => `${file.url} (${file.error ?? "unreadable"})`).join(", ");
    throw new NonRetryableJobError(`No readable XML sitemap found. Tried: ${tried}`);
  }
  for (const [index, body] of crawl.bodies.entries()) {
    await getStorage().put(
      tenantKey(organizationId, "sitemaps", jobRunId, `${index}.xml`),
      body.text,
      "application/xml",
    );
  }

  const rows: PageRow[] = [...crawl.pages].map(([url, lastModified]) => ({
    url,
    path: new URL(url).pathname,
    pageType: classifyPage(url, brand.domain),
    lastModified,
  }));
  const byType: Partial<Record<PageType, number>> = {};
  for (const row of rows) byType[row.pageType] = (byType[row.pageType] ?? 0) + 1;

  const { inserted, firstInventory } = await withTenant(organizationId, async (tx) => {
    const firstInventory = (await tx.websitePage.count({ where: { brandId: brand.id } })) === 0;
    const inserted = await upsertPages(tx, { organizationId, brandId: brand.id, runId: jobRunId }, rows);
    return { inserted, firstInventory };
  });

  ctx.log.info({ files: crawl.files.length, pages: rows.length, inserted }, "page inventory recorded");
  return {
    usedDefaultLocation: crawl.usedDefaultLocation,
    files: crawl.files,
    pages: rows.length,
    newPages: firstInventory ? 0 : inserted,
    firstInventory,
    offSite: crawl.offSite,
    truncated: crawl.truncated,
    byType,
  };
});
