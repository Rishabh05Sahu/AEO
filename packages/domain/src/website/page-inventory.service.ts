import { withTenant, type WebsitePage } from "@acknowleg/db";
import { enqueueJob, type JobQueue } from "@acknowleg/jobs";
import { assertPermission, type TenantContext } from "@acknowleg/tenancy";
import { z } from "zod";
import { recordAudit } from "../audit";
import { getBrand } from "../brands";
import { PAGE_TYPES, type PageType } from "./classify-page";
import { pageInventoryJob, pageInventoryOutputSchema, type PageInventoryOutput } from "./page-inventory.schema";

/** Repeated clicks within this window reuse the same run. */
const DEDUPE_WINDOW_MS = 60_000;
export const PAGE_LIST_LIMIT = 200;
const storedErrorSchema = z.object({ message: z.string() });

export interface PageInventory {
  latest: { status: string; createdAt: Date; errorMessage: string | null } | null;
  /** The newest successful inventory; its pages are what the site currently lists. */
  current: { finishedAt: Date | null; output: PageInventoryOutput } | null;
  counts: { pageType: PageType; pages: number }[];
  pages: WebsitePage[];
  /** Pages matching the filter (the list is capped at PAGE_LIST_LIMIT). */
  matching: number;
}

export async function requestPageInventory(ctx: TenantContext, queue: JobQueue, brandId: string) {
  assertPermission(ctx, "brand:write");
  const brand = await getBrand(ctx, brandId);
  const bucket = Math.floor(Date.now() / DEDUPE_WINDOW_MS);
  const { jobRun, deduplicated } = await enqueueJob(
    queue,
    pageInventoryJob,
    { brandId: brand.id },
    { organizationId: ctx.organizationId, createdById: ctx.userId, idempotencyKey: `${brand.id}:${bucket}` },
  );
  if (!deduplicated) {
    await withTenant(ctx.organizationId, (tx) =>
      recordAudit(tx, ctx, { action: "website.inventory_requested", targetType: "brand", targetId: brand.id }),
    );
  }
  return jobRun;
}

export async function getPageInventory(
  ctx: TenantContext,
  brandId: string,
  filter: { pageType?: string | undefined } = {},
): Promise<PageInventory> {
  assertPermission(ctx, "brand:read");
  const brand = await getBrand(ctx, brandId);
  const pageType = PAGE_TYPES.find((type) => type === filter.pageType);

  return withTenant(ctx.organizationId, async (tx) => {
    const runs = {
      organizationId: ctx.organizationId,
      jobName: pageInventoryJob.name,
      input: { path: ["brandId"], equals: brand.id },
    };
    const [latest, succeeded] = await Promise.all([
      tx.jobRun.findFirst({ where: runs, orderBy: { createdAt: "desc" } }),
      tx.jobRun.findFirst({ where: { ...runs, status: "succeeded" }, orderBy: { createdAt: "desc" } }),
    ]);
    const output = pageInventoryOutputSchema.safeParse(succeeded?.output);
    const error = storedErrorSchema.safeParse(latest?.error);
    const summary = {
      latest: latest
        ? {
            status: latest.status,
            createdAt: latest.createdAt,
            errorMessage: error.success ? error.data.message : null,
          }
        : null,
      current: succeeded && output.success ? { finishedAt: succeeded.finishedAt, output: output.data } : null,
    };
    if (!succeeded) return { ...summary, counts: [], pages: [], matching: 0 };

    const where = { organizationId: ctx.organizationId, brandId: brand.id, lastSeenRunId: succeeded.id };
    const [grouped, pages, matching] = await Promise.all([
      tx.websitePage.groupBy({ by: ["pageType"], where, _count: { _all: true } }),
      tx.websitePage.findMany({ where: { ...where, pageType }, orderBy: { url: "asc" }, take: PAGE_LIST_LIMIT }),
      tx.websitePage.count({ where: { ...where, pageType } }),
    ]);
    const counts = PAGE_TYPES.flatMap((type) => {
      const row = grouped.find((g) => g.pageType === type);
      return row ? [{ pageType: type, pages: row._count._all }] : [];
    });
    return { ...summary, counts, pages, matching };
  });
}
