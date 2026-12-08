import { withTenant } from "@acknowleg/db";
import { enqueueJob, type JobQueue } from "@acknowleg/jobs";
import { assertPermission, type TenantContext } from "@acknowleg/tenancy";
import { recordAudit } from "../audit";
import { getBrand } from "../brands";
import { z } from "zod";
import { crawlerAccessResultSchema, robotsCheckJob, type CrawlerAccessResult } from "./crawler-access.schema";

/** Repeated clicks within this window reuse the same run instead of fetching again. */
const DEDUPE_WINDOW_MS = 60_000;
const storedErrorSchema = z.object({ message: z.string() });

export interface CrawlerAccessCheck {
  id: string;
  status: string;
  createdAt: Date;
  finishedAt: Date | null;
  errorMessage: string | null;
  result: CrawlerAccessResult | null;
}

export async function requestCrawlerAccessCheck(ctx: TenantContext, queue: JobQueue, brandId: string) {
  assertPermission(ctx, "brand:write");
  const brand = await getBrand(ctx, brandId);
  const bucket = Math.floor(Date.now() / DEDUPE_WINDOW_MS);
  const { jobRun, deduplicated } = await enqueueJob(
    queue,
    robotsCheckJob,
    { brandId: brand.id },
    {
      organizationId: ctx.organizationId,
      createdById: ctx.userId,
      idempotencyKey: `${brand.id}:${bucket}`,
    },
  );
  if (!deduplicated) {
    await withTenant(ctx.organizationId, (tx) =>
      recordAudit(tx, ctx, { action: "crawler_access.check_requested", targetType: "brand", targetId: brand.id }),
    );
  }
  return jobRun;
}

export async function getLatestCrawlerAccessCheck(
  ctx: TenantContext,
  brandId: string,
): Promise<CrawlerAccessCheck | null> {
  assertPermission(ctx, "brand:read");
  const run = await withTenant(ctx.organizationId, (tx) =>
    tx.jobRun.findFirst({
      where: {
        organizationId: ctx.organizationId,
        jobName: robotsCheckJob.name,
        input: { path: ["brandId"], equals: brandId },
      },
      orderBy: { createdAt: "desc" },
    }),
  );
  if (!run) return null;
  const parsed = crawlerAccessResultSchema.safeParse(run.output);
  const error = storedErrorSchema.safeParse(run.error);
  return {
    id: run.id,
    status: run.status,
    createdAt: run.createdAt,
    finishedAt: run.finishedAt,
    errorMessage: error.success ? error.data.message : null,
    result: parsed.success ? parsed.data : null,
  };
}
