import {
  AnswerEngineError,
  getConfiguredEngines,
  type AnswerEngineAdapter,
  type RawAnswer,
} from "@acknowleg/answer-engines";
import { withTenant } from "@acknowleg/db";
import { NonRetryableJobError, registerJob, type JobContext } from "@acknowleg/jobs";
import { ANSWER_ENGINE_CALL, recordUsage, remainingAnswerEngineCalls } from "../usage";
import { notifyMembers } from "../notifications";
import { alertMessage, isAlertWorthy } from "./change-alerts";
import { recordAnswerChange } from "./change.repository";
import { classifyCitations, extractMentions, type TrackedEntity } from "./extraction";
import { loadRawAnswer, rawAnswerKey, saveRawAnswer } from "./raw-answer-store";
import { runPromptJob } from "./run-prompt.job";
import { checkSnapshotClaims } from "../factcheck/check-answer";
import { scanSnapshotProducts } from "../shopping/scan";
import { analyzeSnapshotSentiment } from "./sentiment/analyze-sentiment";
import { loadRunContext, markRun, saveSnapshot } from "./visibility.repository";

type Ctx = JobContext<{ promptRunId: string }>;

/** Fails the run permanently: no retry can help (missing engine, quota, auth, bad input). */
async function failRun(ctx: Ctx, message: string): Promise<never> {
  await markRun(ctx.organizationId, ctx.input.promptRunId, { status: "failed", errorMessage: message });
  throw new NonRetryableJobError(message);
}

async function collectAnswer(ctx: Ctx, adapter: AnswerEngineAdapter, prompt: { text: string; country: string }) {
  const key = rawAnswerKey(ctx.organizationId, ctx.input.promptRunId);
  const stored = await loadRawAnswer(key);
  if (stored) return { raw: stored, key };

  const remaining = await withTenant(ctx.organizationId, (tx) => remainingAnswerEngineCalls(tx, ctx.organizationId));
  if (remaining <= 0) return failRun(ctx, "Monthly answer-engine call limit reached");

  let raw: RawAnswer;
  try {
    raw = await adapter.runPrompt({ prompt: prompt.text, country: prompt.country });
  } catch (error) {
    if (!(error instanceof AnswerEngineError) || error.retryable) {
      const message = error instanceof Error ? error.message : String(error);
      if (ctx.isFinalAttempt) return failRun(ctx, message);
      await markRun(ctx.organizationId, ctx.input.promptRunId, { status: "queued", errorMessage: message });
      throw error;
    }
    return failRun(ctx, error.message);
  }

  // Store and meter immediately: the provider has charged us whatever happens next.
  await saveRawAnswer(key, raw);
  const usage = adapter.normalize(raw).usage;
  await withTenant(ctx.organizationId, (tx) =>
    recordUsage(tx, ctx.organizationId, {
      meter: ANSWER_ENGINE_CALL,
      provider: raw.engine,
      model: raw.model,
      inputTokens: usage.inputTokens,
      outputTokens: usage.outputTokens,
      toolCalls: usage.toolCalls,
      jobRunId: ctx.jobRunId,
    }),
  );
  return { raw, key };
}

export const runPromptRegistration = registerJob(runPromptJob, async (ctx) => {
  const run = await loadRunContext(ctx.organizationId, ctx.input.promptRunId);
  if (!run) throw new NonRetryableJobError("Prompt run no longer exists");
  if (run.status === "succeeded") return { skipped: "already succeeded" };

  const adapter = getConfiguredEngines().get(run.engine);
  if (!adapter) return failRun(ctx, `Answer engine "${run.engine}" is not configured`);

  await markRun(ctx.organizationId, run.id, { status: "running" });
  const { raw, key } = await collectAnswer(ctx, adapter, run.prompt);
  const answer = adapter.normalize(raw);

  const { brand } = run;
  const entities: TrackedEntity[] = [
    { competitorId: null, name: brand.name, aliases: brand.aliases, domain: brand.domain },
    ...brand.competitors.map((c) => ({ competitorId: c.id, name: c.name, aliases: c.aliases, domain: c.domain })),
  ];
  const mentions = extractMentions(answer.text, entities);
  const citations = classifyCitations(answer.citations, brand.domain, brand.competitors);

  const competitorNames = new Map(brand.competitors.map((c) => [c.id, c.name]));
  const snapshot = await withTenant(ctx.organizationId, async (tx) => {
    const saved = await saveSnapshot(
      tx,
      {
        organizationId: ctx.organizationId,
        brandId: brand.id,
        promptRunId: run.id,
        engine: raw.engine,
        model: raw.model,
        collectionMethod: raw.collectionMethod,
        country: run.prompt.country,
        answerText: answer.text,
        searchQueries: answer.searchQueries,
        providerResponseId: raw.providerResponseId,
        rawStorageKey: key,
        collectedAt: raw.collectedAt,
      },
      mentions,
      citations,
    );
    const change = await recordAnswerChange(tx, saved, run.promptId, competitorNames);
    if (change && isAlertWorthy(change.diff)) {
      await notifyMembers(
        tx,
        ctx.organizationId,
        {
          kind: `visibility.${change.diff.kind}`,
          ...alertMessage(change.diff, { brandName: brand.name, promptText: run.prompt.text, engine: raw.engine }),
          link: `brands/${brand.id}/answers/${saved.id}`,
          sourceId: change.id,
        },
        { brandId: brand.id },
      );
    }
    return saved;
  });
  ctx.log.info({ snapshotId: snapshot.id, mentions: mentions.length, citations: citations.length }, "answer recorded");

  // Best effort: the answer is already recorded, so a sentiment failure must not fail the run.
  // Answers left without sentiment can be analyzed later from the dashboard.
  const sentiment = await analyzeSnapshotSentiment(ctx.organizationId, snapshot.id, ctx.jobRunId).catch(
    (error: unknown) => {
      ctx.log.warn({ err: error, snapshotId: snapshot.id }, "sentiment analysis failed");
      return { status: "failed" as const };
    },
  );
  // Best effort, like sentiment: check what the answer says about the brand against its claims.
  const factcheck = await checkSnapshotClaims(ctx.organizationId, snapshot.id, ctx.jobRunId).catch((error: unknown) => {
    ctx.log.warn({ err: error, snapshotId: snapshot.id }, "claim check failed");
    return { status: "failed" as const };
  });
  // Deterministic and cheap; still best effort so a catalog problem never fails monitoring.
  const shopping = await scanSnapshotProducts(ctx.organizationId, snapshot.id).catch((error: unknown) => {
    ctx.log.warn({ err: error, snapshotId: snapshot.id }, "product scan failed");
    return { status: "failed" as const, products: 0 };
  });
  return {
    snapshotId: snapshot.id,
    mentions: mentions.length,
    citations: citations.length,
    sentiment: sentiment.status,
    factcheck: factcheck.status,
    products: shopping.products,
  };
});
