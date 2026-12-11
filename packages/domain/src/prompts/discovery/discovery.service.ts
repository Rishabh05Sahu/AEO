import { getPromptSuggester } from "@statwide/answer-engines";
import { conflict, isUuid, notFound, validationFailed } from "@statwide/core";
import { withTenant, type PromptSuggestion, type Tx } from "@statwide/db";
import { enqueueJob, type JobQueue } from "@statwide/jobs";
import { assertPermission, type TenantContext } from "@statwide/tenancy";
import { z } from "zod";
import { recordAudit } from "../../audit";
import { getBrand } from "../../brands";
import { parseInput } from "../../shared/parse-input";
import { remainingAnswerEngineCalls } from "../../usage";
import { insertPrompt, mapDuplicate } from "../prompt.service";
import {
  discoverPromptsJob,
  discoverPromptsSchema,
  discoveryOutputSchema,
  type DiscoveryOutput,
} from "./discovery.schema";

/** Repeated clicks within this window reuse the same run instead of calling the model again. */
const DEDUPE_WINDOW_MS = 60_000;
const storedErrorSchema = z.object({ message: z.string() });

export interface PromptDiscovery {
  /** false when no model is configured: the UI hides the request form. */
  available: boolean;
  latest: { status: string; createdAt: Date; errorMessage: string | null; output: DiscoveryOutput | null } | null;
  pending: PromptSuggestion[];
}

export async function requestPromptSuggestions(ctx: TenantContext, queue: JobQueue, brandId: string, input: unknown) {
  assertPermission(ctx, "prompt:write");
  const data = parseInput(discoverPromptsSchema, input);
  if (!getPromptSuggester()) throw validationFailed("No AI model is configured to suggest prompts");
  const brand = await getBrand(ctx, brandId);
  const remaining = await withTenant(ctx.organizationId, (tx) => remainingAnswerEngineCalls(tx, ctx.organizationId));
  if (remaining <= 0) throw conflict("Your organization has used all answer-engine calls for this month");

  const bucket = Math.floor(Date.now() / DEDUPE_WINDOW_MS);
  const { jobRun, deduplicated } = await enqueueJob(
    queue,
    discoverPromptsJob,
    { brandId: brand.id, ...data },
    { organizationId: ctx.organizationId, createdById: ctx.userId, idempotencyKey: `${brand.id}:${bucket}` },
  );
  if (!deduplicated) {
    await withTenant(ctx.organizationId, (tx) =>
      recordAudit(tx, ctx, { action: "prompt.suggestions_requested", targetType: "brand", targetId: brand.id }),
    );
  }
  return jobRun;
}

export async function getPromptDiscovery(ctx: TenantContext, brandId: string): Promise<PromptDiscovery> {
  assertPermission(ctx, "brand:read");
  const brand = await getBrand(ctx, brandId);
  const [run, pending] = await withTenant(ctx.organizationId, (tx) =>
    Promise.all([
      tx.jobRun.findFirst({
        where: {
          organizationId: ctx.organizationId,
          jobName: discoverPromptsJob.name,
          input: { path: ["brandId"], equals: brand.id },
        },
        orderBy: { createdAt: "desc" },
      }),
      tx.promptSuggestion.findMany({
        where: { organizationId: ctx.organizationId, brandId: brand.id, status: "pending" },
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      }),
    ]),
  );
  const output = discoveryOutputSchema.safeParse(run?.output);
  const error = storedErrorSchema.safeParse(run?.error);
  return {
    available: getPromptSuggester() !== null,
    latest: run
      ? {
          status: run.status,
          createdAt: run.createdAt,
          errorMessage: error.success ? error.data.message : null,
          output: output.success ? output.data : null,
        }
      : null,
    pending,
  };
}

/** Turns a pending suggestion into an active prompt (same limits and audit as adding one by hand). */
export async function acceptPromptSuggestion(ctx: TenantContext, suggestionId: string) {
  assertPermission(ctx, "prompt:write");
  return mapDuplicate(() =>
    withTenant(ctx.organizationId, async (tx) => {
      const suggestion = await requirePending(tx, ctx, suggestionId);
      const prompt = await insertPrompt(tx, ctx, suggestion.brandId, {
        text: suggestion.text,
        country: suggestion.country,
        language: suggestion.language,
      });
      await decide(tx, ctx, suggestionId, { status: "accepted", promptId: prompt.id });
      return prompt;
    }),
  );
}

export async function dismissPromptSuggestion(ctx: TenantContext, suggestionId: string): Promise<void> {
  assertPermission(ctx, "prompt:write");
  await withTenant(ctx.organizationId, async (tx) => {
    await requirePending(tx, ctx, suggestionId);
    await decide(tx, ctx, suggestionId, { status: "dismissed", promptId: null });
  });
}

async function requirePending(tx: Tx, ctx: TenantContext, id: string): Promise<PromptSuggestion> {
  const suggestion = isUuid(id)
    ? await tx.promptSuggestion.findFirst({ where: { id, organizationId: ctx.organizationId } })
    : null;
  if (!suggestion) throw notFound("Suggestion");
  if (suggestion.status !== "pending") throw conflict("This suggestion has already been reviewed");
  return suggestion;
}

/** Conditional update: two reviewers acting at once cannot both decide the same suggestion. */
async function decide(
  tx: Tx,
  ctx: TenantContext,
  id: string,
  decision: { status: "accepted" | "dismissed"; promptId: string | null },
): Promise<void> {
  const { count } = await tx.promptSuggestion.updateMany({
    where: { id, status: "pending" },
    data: { ...decision, decidedById: ctx.userId, decidedAt: new Date() },
  });
  if (count !== 1) throw conflict("This suggestion has already been reviewed");
  await recordAudit(tx, ctx, {
    action: `prompt.suggestion_${decision.status}`,
    targetType: "prompt_suggestion",
    targetId: id,
  });
}
