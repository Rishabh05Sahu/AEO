import {
  AnswerEngineError,
  getPromptSuggester,
  type PromptSuggester,
  type SuggestionRequest,
} from "@statwide/answer-engines";
import { withTenant } from "@statwide/db";
import { NonRetryableJobError, registerJob, type JobContext } from "@statwide/jobs";
import { tenantKey } from "@statwide/storage";
import { ANSWER_ENGINE_CALL, recordUsage, remainingAnswerEngineCalls } from "../../usage";
import { loadRawAnswer, saveRawAnswer } from "../../visibility/raw-answer-store";
import { languageLabel } from "../languages";
import { discoverPromptsJob, SUGGESTIONS_PER_RUN, type DiscoveryOutput } from "./discovery.schema";
import { filterSuggestions } from "./filter-suggestions";

type Ctx = JobContext<{ brandId: string; category: string; country: string; language: string }>;

/** Calls the model once per run; a retry reuses the stored response instead of paying again. */
async function collect(ctx: Ctx, suggester: PromptSuggester, request: SuggestionRequest) {
  const key = tenantKey(ctx.organizationId, "prompt-suggestions", `${ctx.jobRunId}.json`);
  const stored = await loadRawAnswer(key);
  if (stored) return stored;

  const remaining = await withTenant(ctx.organizationId, (tx) => remainingAnswerEngineCalls(tx, ctx.organizationId));
  if (remaining <= 0) throw new NonRetryableJobError("Monthly answer-engine call limit reached");

  const raw = await suggester.suggest(request).catch((error: unknown) => {
    if (error instanceof AnswerEngineError && !error.retryable) throw new NonRetryableJobError(error.message);
    throw error;
  });
  await saveRawAnswer(key, raw);
  const { usage } = parse(suggester, raw);
  await withTenant(ctx.organizationId, (tx) =>
    recordUsage(tx, ctx.organizationId, {
      meter: ANSWER_ENGINE_CALL,
      provider: raw.engine,
      model: raw.model,
      inputTokens: usage.inputTokens,
      outputTokens: usage.outputTokens,
      jobRunId: ctx.jobRunId,
    }),
  );
  return raw;
}

function parse(suggester: PromptSuggester, raw: Parameters<PromptSuggester["parse"]>[0]) {
  try {
    return suggester.parse(raw);
  } catch (error) {
    if (error instanceof AnswerEngineError) throw new NonRetryableJobError(error.message);
    throw error;
  }
}

/** Asks a model for unbranded buyer questions and queues the new ones for human review. */
export const discoverPromptsRegistration = registerJob(discoverPromptsJob, async (ctx): Promise<DiscoveryOutput> => {
  const { organizationId, input } = ctx;
  const suggester = getPromptSuggester();
  if (!suggester) throw new NonRetryableJobError("No AI model is configured to suggest prompts");

  const context = await withTenant(organizationId, async (tx) => {
    const brand = await tx.brand.findFirst({
      where: { id: input.brandId, organizationId },
      include: { competitors: { select: { name: true } } },
    });
    if (!brand) return null;
    const where = { brandId: brand.id, country: input.country };
    const [prompts, suggestions] = await Promise.all([
      tx.prompt.findMany({ where, select: { text: true } }),
      tx.promptSuggestion.findMany({ where, select: { text: true } }),
    ]);
    // An accepted suggestion is also a prompt: list each text once.
    return { brand, knownTexts: [...new Set([...prompts, ...suggestions].map((row) => row.text))] };
  });
  if (!context) throw new NonRetryableJobError("Brand no longer exists");
  const { brand, knownTexts } = context;

  const raw = await collect(ctx, suggester, {
    brandName: brand.name,
    category: input.category,
    competitors: brand.competitors.map((c) => c.name),
    existingPrompts: knownTexts,
    country: input.country,
    language: languageLabel(input.language),
    count: SUGGESTIONS_PER_RUN,
  });
  const { prompts } = parse(suggester, raw);
  const entity = { competitorId: null, name: brand.name, aliases: brand.aliases, domain: brand.domain };
  const { kept, skipped } = filterSuggestions(prompts, { brand: entity, knownTexts, limit: SUGGESTIONS_PER_RUN });

  const { count } = await withTenant(organizationId, (tx) =>
    tx.promptSuggestion.createMany({
      data: kept.map((prompt) => ({
        ...prompt,
        organizationId,
        brandId: brand.id,
        jobRunId: ctx.jobRunId,
        country: input.country,
        language: input.language,
        engine: raw.engine,
        model: raw.model,
      })),
      skipDuplicates: true,
    }),
  );
  ctx.log.info({ proposed: prompts.length, added: count, skipped }, "prompt suggestions recorded");
  return { engine: raw.engine, model: raw.model, proposed: prompts.length, added: count, skipped };
});
