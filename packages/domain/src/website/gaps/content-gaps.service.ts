import { withTenant } from "@acknowleg/db";
import { assertPermission, type TenantContext } from "@acknowleg/tenancy";
import { getBrand } from "../../brands";
import { getVisibilityOverview } from "../../visibility";
import { pageInventoryJob } from "../page-inventory.schema";
import { findContentGaps, type ContentGap } from "./find-content-gaps";

export interface ContentGapReport {
  /** false until a page inventory has succeeded: gaps need to know which pages exist. */
  hasInventory: boolean;
  /** Answers collected in the visibility window; without them gaps are not ranked by visibility. */
  answers: number;
  windowDays: number;
  gaps: ContentGap[];
}

/** Content gaps computed on read from the latest page inventory and measured visibility. */
export async function getContentGaps(ctx: TenantContext, brandId: string): Promise<ContentGapReport> {
  assertPermission(ctx, "brand:read");
  assertPermission(ctx, "visibility:read");
  const brand = await getBrand(ctx, brandId);

  const [data, overview] = await Promise.all([
    withTenant(ctx.organizationId, async (tx) => {
      const run = await tx.jobRun.findFirst({
        where: {
          organizationId: ctx.organizationId,
          jobName: pageInventoryJob.name,
          status: "succeeded",
          input: { path: ["brandId"], equals: brand.id },
        },
        orderBy: { createdAt: "desc" },
        select: { id: true },
      });
      const [competitors, pages] = await Promise.all([
        tx.competitor.findMany({
          where: { brandId: brand.id },
          select: { id: true, name: true, aliases: true, domain: true },
          orderBy: { name: "asc" },
        }),
        run
          ? tx.websitePage.findMany({
              where: { organizationId: ctx.organizationId, brandId: brand.id, lastSeenRunId: run.id },
              select: { url: true, pageType: true },
            })
          : Promise.resolve([]),
      ]);
      return { hasInventory: run !== null, competitors, pages };
    }),
    getVisibilityOverview(ctx, brand.id),
  ]);

  const measured = overview.totalAnswers > 0;
  const rateOf = (competitorId: string | null) =>
    measured ? (overview.entities.find((e) => e.competitorId === competitorId)?.mentionRate ?? 0) : null;
  const report = { hasInventory: data.hasInventory, answers: overview.totalAnswers, windowDays: overview.windowDays };
  if (!data.hasInventory) return { ...report, gaps: [] };

  const gaps = findContentGaps({
    brand: { name: brand.name, aliases: brand.aliases, mentionRate: rateOf(null) },
    competitors: data.competitors.map((c) => ({ ...c, mentionRate: rateOf(c.id) })),
    pages: data.pages,
    prompts: overview.prompts,
  });
  return { ...report, gaps };
}
