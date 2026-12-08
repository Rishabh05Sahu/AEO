import { getSentimentAnalyzer } from "@acknowleg/answer-engines";
import { validationFailed } from "@acknowleg/core";
import { withTenant } from "@acknowleg/db";
import { enqueueJob, type JobQueue } from "@acknowleg/jobs";
import { assertPermission, type TenantContext } from "@acknowleg/tenancy";
import { recordAudit } from "../../audit";
import { requireBrand } from "../../brands/brand.service";
import { sentimentBackfillJob, sentimentBackfillOutputSchema, type SentimentBackfillOutput } from "./sentiment.schema";
import {
  brandConcerns,
  summarizeByEntity,
  topDescriptors,
  type DescriptorCount,
  type EntitySentimentSummary,
  type SentimentRow,
} from "./summarize-sentiment";

const DAY_MS = 86_400_000;
const DEFAULT_WINDOW_DAYS = 30;
const DEDUPE_WINDOW_MS = 60_000;

export interface SentimentOverview {
  /** Whether a model is configured to analyze new answers. */
  available: boolean;
  windowDays: number;
  entities: EntitySentimentSummary[];
  descriptors: DescriptorCount[];
  concerns: SentimentRow[];
  /** Answers in the window that mention a company but have no verified sentiment. */
  unanalyzed: number;
  /** "engine · model · classifier version" labels behind the numbers. */
  sources: string[];
  latestBackfill: { status: string; output: SentimentBackfillOutput | null } | null;
}

/** Queues sentiment analysis for recent answers collected without it. */
export async function requestSentimentBackfill(ctx: TenantContext, queue: JobQueue, brandId: string) {
  assertPermission(ctx, "visibility:run");
  if (!getSentimentAnalyzer()) throw validationFailed("No AI model is configured to analyze sentiment");
  await withTenant(ctx.organizationId, (tx) => requireBrand(tx, ctx, brandId));
  const bucket = Math.floor(Date.now() / DEDUPE_WINDOW_MS);
  const { jobRun, deduplicated } = await enqueueJob(
    queue,
    sentimentBackfillJob,
    { brandId },
    { organizationId: ctx.organizationId, createdById: ctx.userId, idempotencyKey: `${brandId}:${bucket}` },
  );
  if (!deduplicated) {
    await withTenant(ctx.organizationId, (tx) =>
      recordAudit(tx, ctx, { action: "visibility.sentiment_requested", targetType: "brand", targetId: brandId }),
    );
  }
  return jobRun;
}

export async function getSentimentOverview(
  ctx: TenantContext,
  brandId: string,
  windowDays = DEFAULT_WINDOW_DAYS,
): Promise<SentimentOverview> {
  assertPermission(ctx, "visibility:read");
  const since = new Date(Date.now() - windowDays * DAY_MS);
  return withTenant(ctx.organizationId, async (tx) => {
    await requireBrand(tx, ctx, brandId);
    const [sentiments, unanalyzed, latest] = await Promise.all([
      tx.answerSentiment.findMany({
        where: { brandId, snapshot: { collectedAt: { gte: since } } },
        include: { snapshot: { select: { collectedAt: true } } },
      }),
      tx.answerSnapshot.count({
        where: { brandId, collectedAt: { gte: since }, mentions: { some: {} }, sentiments: { none: {} } },
      }),
      tx.jobRun.findFirst({
        where: {
          organizationId: ctx.organizationId,
          jobName: sentimentBackfillJob.name,
          input: { path: ["brandId"], equals: brandId },
        },
        orderBy: { createdAt: "desc" },
      }),
    ]);
    const rows: SentimentRow[] = sentiments.map((s) => ({ ...s, collectedAt: s.snapshot.collectedAt }));
    const output = sentimentBackfillOutputSchema.safeParse(latest?.output);
    return {
      available: getSentimentAnalyzer() !== null,
      windowDays,
      entities: summarizeByEntity(rows),
      descriptors: topDescriptors(rows),
      concerns: brandConcerns(rows),
      unanalyzed,
      sources: [...new Set(sentiments.map((s) => `${s.engine} · ${s.model} · ${s.classifierVersion}`))].sort(),
      latestBackfill: latest ? { status: latest.status, output: output.success ? output.data : null } : null,
    };
  });
}
