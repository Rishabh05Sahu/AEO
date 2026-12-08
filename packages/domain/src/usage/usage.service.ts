import { withTenant, type Tx } from "@acknowleg/db";
import { assertPermission, type TenantContext } from "@acknowleg/tenancy";
import { getLimit, startOfMonthUtc } from "./entitlements";

export const ANSWER_ENGINE_CALL = "answer_engine.call";

export interface UsageRecord {
  meter: string;
  quantity?: number;
  provider?: string;
  model?: string;
  inputTokens?: number | null;
  outputTokens?: number | null;
  toolCalls?: number;
  jobRunId?: string;
}

/** Appends a metered usage event (usage_events is insert-only for the application). */
export async function recordUsage(tx: Tx, organizationId: string, usage: UsageRecord): Promise<void> {
  await tx.usageEvent.create({
    data: {
      organizationId,
      meter: usage.meter,
      quantity: usage.quantity ?? 1,
      provider: usage.provider ?? null,
      model: usage.model ?? null,
      inputTokens: usage.inputTokens ?? null,
      outputTokens: usage.outputTokens ?? null,
      toolCalls: usage.toolCalls ?? null,
      jobRunId: usage.jobRunId ?? null,
    },
  });
}

export async function monthlyUsage(tx: Tx, organizationId: string, meter: string): Promise<number> {
  const result = await tx.usageEvent.aggregate({
    where: { organizationId, meter, createdAt: { gte: startOfMonthUtc() } },
    _sum: { quantity: true },
  });
  return result._sum.quantity ?? 0;
}

/** Remaining answer-engine calls this month (never negative). */
export async function remainingAnswerEngineCalls(tx: Tx, organizationId: string): Promise<number> {
  const [limit, used] = await Promise.all([
    getLimit(tx, organizationId, "answer_engine.calls.monthly"),
    monthlyUsage(tx, organizationId, ANSWER_ENGINE_CALL),
  ]);
  return Math.max(0, limit - used);
}

export interface UsageSummary {
  answerEngineCalls: { used: number; limit: number };
  inputTokens: number;
  outputTokens: number;
}

export async function getUsageSummary(ctx: TenantContext): Promise<UsageSummary> {
  assertPermission(ctx, "usage:read");
  return withTenant(ctx.organizationId, async (tx) => {
    const since = startOfMonthUtc();
    const [limit, totals] = await Promise.all([
      getLimit(tx, ctx.organizationId, "answer_engine.calls.monthly"),
      tx.usageEvent.aggregate({
        where: { organizationId: ctx.organizationId, meter: ANSWER_ENGINE_CALL, createdAt: { gte: since } },
        _sum: { quantity: true, inputTokens: true, outputTokens: true },
      }),
    ]);
    return {
      answerEngineCalls: { used: totals._sum.quantity ?? 0, limit },
      inputTokens: totals._sum.inputTokens ?? 0,
      outputTokens: totals._sum.outputTokens ?? 0,
    };
  });
}
