import { AnswerEngineError, getAnalyst, type AnalystModel, type AnalystTurn } from "@acknowleg/answer-engines";
import { withTenantUser, type Prisma } from "@acknowleg/db";
import { NonRetryableJobError, registerJob } from "@acknowleg/jobs";
import { tenantKey } from "@acknowleg/storage";
import { assertPermission, resolveTenantById } from "@acknowleg/tenancy";
import { meteredModelCall } from "../competitors/model-call";
import { answerQuestionJob, HISTORY_TURNS, MAX_PLAN_ROUNDS } from "./analyst.schema";
import { ANALYST_TOOLS, executeCalls, type ExecutedResult } from "./tools/catalog";
import { verifyAnswer } from "./verify-answer";

const toJson = (value: unknown) => value as Prisma.InputJsonValue;
const paragraphsOf = (value: unknown) => (value as { text: string }[]).map((p) => p.text).join(" ");

/**
 * Answers one question: the model picks read-only tools (up to 2 rounds), code runs them as the
 * asking member, the model writes a cited answer from the results, and code keeps only what the
 * results support. Every model call is budget-checked and metered.
 */
export const answerQuestionRegistration = registerJob(answerQuestionJob, async (job) => {
  const { organizationId, input } = job;
  const inUserScope = <T>(fn: Parameters<typeof withTenantUser<T>>[2]) =>
    withTenantUser(organizationId, input.userId, fn);
  const message = await inUserScope((tx) =>
    tx.analystMessage.findFirst({ where: { id: input.messageId }, include: { conversation: true } }),
  );
  if (!message) throw new NonRetryableJobError("Question no longer exists");
  if (message.status === "answered") return { skipped: "already answered" };
  const setMessage = (data: Prisma.AnalystMessageUpdateInput) =>
    inUserScope((tx) => tx.analystMessage.update({ where: { id: message.id }, data }));

  try {
    const configured = getAnalyst();
    if (!configured) throw new NonRetryableJobError("No AI model is configured for the analyst");
    const model: AnalystModel = configured;
    // Permissions are re-checked now: a member removed since asking gets nothing.
    const ctx = await resolveTenantById(input.userId, organizationId);
    assertPermission(ctx, "analyst:use");
    await setMessage({ status: "running", errorMessage: null });

    const [brand, earlier] = await inUserScope(
      async (tx) =>
        [
          await tx.brand.findFirstOrThrow({
            where: { id: message.conversation.brandId },
            select: { id: true, name: true },
          }),
          await tx.analystMessage.findMany({
            where: { conversationId: message.conversationId, status: "answered", createdAt: { lt: message.createdAt } },
            orderBy: { createdAt: "desc" },
            take: HISTORY_TURNS,
          }),
        ] as const,
    );
    const history: AnalystTurn[] = earlier
      .reverse()
      .map((m) => ({ question: m.question, answer: paragraphsOf(m.paragraphs) }));
    const call = <T>(
      name: string,
      run: () => ReturnType<typeof model.plan>,
      usage: (
        raw: Awaited<ReturnType<typeof model.plan>>,
      ) => T & { usage: { inputTokens: number | null; outputTokens: number | null } },
    ) =>
      meteredModelCall({
        organizationId,
        jobRunId: job.jobRunId,
        storageKey: tenantKey(organizationId, "analyst", message.id, `${name}.json`),
        call: run,
        usage: (raw) => usage(raw).usage,
      });

    const results: ExecutedResult[] = [];
    const skipped = { unknownTool: 0, invalidArgs: 0, duplicate: 0, overCap: 0 };
    const tools = ANALYST_TOOLS.map((t) => t.spec);
    for (let round = 1; round <= MAX_PLAN_ROUNDS; round++) {
      const raw = await call(
        `plan-${round}`,
        () => model.plan({ brandName: brand.name, question: message.question, history, tools, results }),
        (r) => model.parsePlan(r),
      );
      if (!raw) throw new NonRetryableJobError("Monthly answer-engine call limit reached");
      const executed = await executeCalls(ctx, brand.id, model.parsePlan(raw).calls, results);
      for (const key of Object.keys(skipped) as (keyof typeof skipped)[]) skipped[key] += executed.skipped[key];
      if (executed.results.length === 0) break;
      results.push(...executed.results);
    }

    const raw = await call(
      "compose",
      () => model.compose({ brandName: brand.name, question: message.question, history, results }),
      (r) => model.parseComposition(r),
    );
    if (!raw) throw new NonRetryableJobError("Monthly answer-engine call limit reached");
    const verified = verifyAnswer(model.parseComposition(raw), results);
    await setMessage({
      status: "answered",
      paragraphs: toJson(verified.paragraphs),
      actions: toJson(verified.actions),
      limitations: verified.limitations,
      evidence: toJson(results),
      dropped: toJson({ ...verified.dropped, ...skipped }),
      engine: raw.engine,
      model: raw.model,
      answeredAt: new Date(),
    });
    await inUserScope((tx) =>
      tx.analystConversation.update({ where: { id: message.conversationId }, data: { updatedAt: new Date() } }),
    );
    return { results: results.length, paragraphs: verified.paragraphs.length, dropped: verified.dropped };
  } catch (error) {
    const final =
      job.isFinalAttempt ||
      error instanceof NonRetryableJobError ||
      (error instanceof AnswerEngineError && !error.retryable);
    const text = error instanceof Error ? error.message : String(error);
    await setMessage({ status: final ? "failed" : "queued", errorMessage: text.slice(0, 500) });
    if (error instanceof AnswerEngineError && !error.retryable) throw new NonRetryableJobError(text);
    throw error;
  }
});
