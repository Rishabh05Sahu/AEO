import { getTextEmbedder } from "@acknowleg/answer-engines";
import { validationFailed } from "@acknowleg/core";
import { withTenant } from "@acknowleg/db";
import { enqueueJob, type JobQueue } from "@acknowleg/jobs";
import { assertPermission, type TenantContext } from "@acknowleg/tenancy";
import { recordAudit } from "../../audit";
import { requireBrand } from "../../brands/brand.service";
import { groupFeaturesJob, groupFeaturesOutputSchema } from "./group-features.job";

const DEDUPE_WINDOW_MS = 60_000;

/** Queues (re)grouping of competitors' features into a comparison. */
export async function requestFeatureComparison(ctx: TenantContext, queue: JobQueue, brandId: string) {
  assertPermission(ctx, "brand:write");
  if (!getTextEmbedder()) throw validationFailed("No embedding model is configured to compare features");
  await withTenant(ctx.organizationId, (tx) => requireBrand(tx, ctx, brandId));
  const bucket = Math.floor(Date.now() / DEDUPE_WINDOW_MS);
  const { jobRun, deduplicated } = await enqueueJob(
    queue,
    groupFeaturesJob,
    { brandId },
    { organizationId: ctx.organizationId, createdById: ctx.userId, idempotencyKey: `${brandId}:${bucket}` },
  );
  if (!deduplicated) {
    await withTenant(ctx.organizationId, (tx) =>
      recordAudit(tx, ctx, { action: "competitor.features_compared", targetType: "brand", targetId: brandId }),
    );
  }
  return jobRun;
}

/**
 * Capabilities across competitors: shared ones (listed by 2+ competitors) as matrix rows, the
 * rest per competitor. Columns are competitors whose features were read, so a gap means "not
 * listed on the watched pages", never "the product lacks it".
 */
export async function getFeatureMatrix(ctx: TenantContext, brandId: string) {
  assertPermission(ctx, "brand:read");
  return withTenant(ctx.organizationId, async (tx) => {
    await requireBrand(tx, ctx, brandId);
    const [groups, competitors, latest] = await Promise.all([
      tx.featureGroup.findMany({
        where: { brandId },
        orderBy: [{ competitors: "desc" }, { name: "asc" }],
        include: { members: { orderBy: { name: "asc" } } },
      }),
      tx.competitor.findMany({ where: { brandId }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
      tx.jobRun.findFirst({
        where: {
          organizationId: ctx.organizationId,
          jobName: groupFeaturesJob.name,
          input: { path: ["brandId"], equals: brandId },
        },
        orderBy: { createdAt: "desc" },
      }),
    ]);
    const listed = new Set(groups.flatMap((g) => g.members.map((m) => m.competitorId)));
    const output = groupFeaturesOutputSchema.safeParse(latest?.output);
    return {
      available: getTextEmbedder() !== null,
      latest: latest
        ? { status: latest.status, createdAt: latest.createdAt, output: output.success ? output.data : null }
        : null,
      competitors: competitors.filter((c) => listed.has(c.id)),
      shared: groups.filter((g) => g.competitors >= 2),
      unique: groups.filter((g) => g.competitors < 2),
    };
  });
}
