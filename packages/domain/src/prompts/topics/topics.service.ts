import { getTextEmbedder } from "@acknowleg/answer-engines";
import { validationFailed } from "@acknowleg/core";
import { withTenant } from "@acknowleg/db";
import { enqueueJob, type JobQueue } from "@acknowleg/jobs";
import { assertPermission, type TenantContext } from "@acknowleg/tenancy";
import { recordAudit } from "../../audit";
import { requireBrand } from "../../brands/brand.service";
import { clusterTopicsJob, clusterTopicsOutputSchema, type ClusterTopicsOutput } from "./topics.schema";

const DEDUPE_WINDOW_MS = 60_000;

export interface TopicSummary {
  id: string;
  name: string;
  nameSource: "auto" | "user";
  promptIds: string[];
}

export interface PromptTopics {
  available: boolean;
  topics: TopicSummary[];
  latest: { status: string; createdAt: Date; output: ClusterTopicsOutput | null } | null;
}

/** Queues (re)grouping of a brand's prompts into topics. */
export async function requestTopicGrouping(ctx: TenantContext, queue: JobQueue, brandId: string) {
  assertPermission(ctx, "prompt:write");
  if (!getTextEmbedder()) throw validationFailed("No embedding model is configured to group prompts");
  await withTenant(ctx.organizationId, (tx) => requireBrand(tx, ctx, brandId));
  const bucket = Math.floor(Date.now() / DEDUPE_WINDOW_MS);
  const { jobRun, deduplicated } = await enqueueJob(
    queue,
    clusterTopicsJob,
    { brandId },
    { organizationId: ctx.organizationId, createdById: ctx.userId, idempotencyKey: `${brandId}:${bucket}` },
  );
  if (!deduplicated) {
    await withTenant(ctx.organizationId, (tx) =>
      recordAudit(tx, ctx, { action: "prompt.topics_requested", targetType: "brand", targetId: brandId }),
    );
  }
  return jobRun;
}

export async function getPromptTopics(ctx: TenantContext, brandId: string): Promise<PromptTopics> {
  assertPermission(ctx, "brand:read");
  return withTenant(ctx.organizationId, async (tx) => {
    await requireBrand(tx, ctx, brandId);
    const [topics, latest] = await Promise.all([
      tx.promptTopic.findMany({
        where: { brandId },
        orderBy: { name: "asc" },
        select: { id: true, name: true, nameSource: true, prompts: { select: { id: true }, orderBy: { text: "asc" } } },
      }),
      tx.jobRun.findFirst({
        where: {
          organizationId: ctx.organizationId,
          jobName: clusterTopicsJob.name,
          input: { path: ["brandId"], equals: brandId },
        },
        orderBy: { createdAt: "desc" },
      }),
    ]);
    const output = clusterTopicsOutputSchema.safeParse(latest?.output);
    return {
      available: getTextEmbedder() !== null,
      topics: topics.map((t) => ({ ...t, promptIds: t.prompts.map((p) => p.id) })),
      latest: latest
        ? { status: latest.status, createdAt: latest.createdAt, output: output.success ? output.data : null }
        : null,
    };
  });
}
