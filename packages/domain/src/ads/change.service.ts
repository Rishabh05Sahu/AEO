import { conflict, forbidden, isUuid, notFound, validationFailed } from "@acknowleg/core";
import { withTenant } from "@acknowleg/db";
import { enqueueJob, type JobQueue } from "@acknowleg/jobs";
import { assertPermission, type TenantContext } from "@acknowleg/tenancy";
import { recordAudit } from "../audit";
import { parseInput } from "../shared/parse-input";
import { requireAdAccount } from "./account.service";
import { budgetChangeSchema, changeDecisionSchema, executeChangeJob, MAX_DECREASE, MAX_INCREASE } from "./ads.schema";
import { toMicros } from "./report-parser";

/** ADV-18/20: proposes a daily budget change. Nothing happens until someone else approves it. */
export async function requestBudgetChange(ctx: TenantContext, brandId: string, accountId: string, input: unknown) {
  assertPermission(ctx, "ads:write");
  const data = parseInput(budgetChangeSchema, input);
  const current = toMicros(data.currentDailyBudget);
  const proposed = toMicros(data.proposedDailyBudget);
  if (current <= 0n || proposed <= 0n) throw validationFailed("Budgets must be above zero");
  if (proposed === current) throw validationFailed("The proposed budget is the same as the current one");
  if (Number(proposed) > Number(current) * MAX_INCREASE || Number(proposed) < Number(current) * MAX_DECREASE) {
    throw validationFailed("One change may at most double the budget or cut it by 90%");
  }
  return withTenant(ctx.organizationId, async (tx) => {
    const account = await requireAdAccount(tx, ctx, brandId, accountId);
    const known = await tx.adCampaignDay.findFirst({ where: { accountId: account.id, campaign: data.campaign } });
    if (!known) throw validationFailed("That campaign is not in this account's imported reports");
    const change = await tx.adChangeRequest.create({
      data: {
        organizationId: ctx.organizationId,
        accountId: account.id,
        campaign: data.campaign,
        kind: "daily_budget",
        currentValueMicros: current,
        proposedValueMicros: proposed,
        reason: data.reason,
        requestedById: ctx.userId,
      },
    });
    await recordAudit(tx, ctx, {
      action: "ads.change_requested",
      targetType: "ad_change",
      targetId: change.id,
      metadata: { campaign: data.campaign, current: data.currentDailyBudget, proposed: data.proposedDailyBudget },
    });
    return change;
  });
}

/**
 * Approves or rejects a pending change (`ads:approve`; never your own request unless owner).
 * Approval queues exactly one execution.
 */
export async function decideBudgetChange(
  ctx: TenantContext,
  queue: JobQueue,
  brandId: string,
  changeId: string,
  input: unknown,
) {
  assertPermission(ctx, "ads:approve");
  const { decision } = parseInput(changeDecisionSchema, input);
  const change = await withTenant(ctx.organizationId, async (tx) => {
    const found = isUuid(changeId) ? await tx.adChangeRequest.findFirst({ where: { id: changeId } }) : null;
    if (!found) throw notFound("Change");
    await requireAdAccount(tx, ctx, brandId, found.accountId);
    if (found.requestedById === ctx.userId && ctx.role !== "owner")
      throw forbidden("Someone else must approve your change");
    const { count } = await tx.adChangeRequest.updateMany({
      where: { id: found.id, status: "pending" },
      data: { status: decision, decidedById: ctx.userId, decidedAt: new Date() },
    });
    if (count === 0) throw conflict("This change has already been decided");
    await recordAudit(tx, ctx, {
      action: `ads.change_${decision}`,
      targetType: "ad_change",
      targetId: found.id,
      metadata: { selfApproval: found.requestedById === ctx.userId },
    });
    return found;
  });
  if (decision === "approved") {
    await enqueueJob(
      queue,
      executeChangeJob,
      { changeId: change.id },
      { organizationId: ctx.organizationId, createdById: ctx.userId, idempotencyKey: change.id },
    );
  }
}
