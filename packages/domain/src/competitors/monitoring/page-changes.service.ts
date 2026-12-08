import { isUuid, notFound } from "@acknowleg/core";
import { withTenant } from "@acknowleg/db";
import { assertPermission, type TenantContext } from "@acknowleg/tenancy";
import { requireBrand } from "../../brands/brand.service";

const RECENT_CHANGES_LIMIT = 30;

/** Newest detected competitor page changes for a brand. */
export async function listCompetitorChanges(ctx: TenantContext, brandId: string) {
  assertPermission(ctx, "brand:read");
  return withTenant(ctx.organizationId, async (tx) => {
    await requireBrand(tx, ctx, brandId);
    return tx.competitorPageChange.findMany({
      where: { brandId },
      orderBy: { detectedAt: "desc" },
      take: RECENT_CHANGES_LIMIT,
      select: {
        id: true,
        detectedAt: true,
        addedCount: true,
        removedCount: true,
        page: { select: { url: true, kind: true, competitor: { select: { name: true } } } },
      },
    });
  });
}

/** One change with its before and after snapshots: the evidence behind an alert. */
export async function getCompetitorChange(ctx: TenantContext, brandId: string, changeId: string) {
  assertPermission(ctx, "brand:read");
  return withTenant(ctx.organizationId, async (tx) => {
    await requireBrand(tx, ctx, brandId);
    const change = isUuid(changeId)
      ? await tx.competitorPageChange.findFirst({
          where: { id: changeId, brandId },
          include: {
            page: { select: { url: true, kind: true, competitor: { select: { name: true } } } },
            before: { select: { fetchedAt: true, title: true, lineCount: true, finalUrl: true } },
            after: { select: { fetchedAt: true, title: true, lineCount: true, finalUrl: true } },
          },
        })
      : null;
    if (!change) throw notFound("Change");
    return change;
  });
}
