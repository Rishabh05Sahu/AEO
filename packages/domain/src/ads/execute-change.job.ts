import { withTenant } from "@acknowleg/db";
import { NonRetryableJobError, registerJob } from "@acknowleg/jobs";
import { notifyMembers } from "../notifications";
import { CONNECTION_REQUIREMENTS, getAdsWriter } from "./ads-writer";
import { executeChangeJob } from "./ads.schema";

/**
 * ADV-20: applies an approved change at most once. The approved → executing transition is a
 * conditional update, so a second delivery finds nothing to claim. Without an API connection the
 * change ends "blocked" with what is needed; every outcome is audited.
 */
export const executeChangeRegistration = registerJob(executeChangeJob, async (job) => {
  const { organizationId, input } = job;
  const claimed = await withTenant(organizationId, async (tx) => {
    const { count } = await tx.adChangeRequest.updateMany({
      where: { id: input.changeId, status: "approved" },
      data: { status: "executing" },
    });
    return count
      ? tx.adChangeRequest.findUniqueOrThrow({ where: { id: input.changeId }, include: { account: true } })
      : null;
  });
  if (!claimed) return { skipped: "not approved or already executed" };

  const writer = getAdsWriter(claimed.account.platform, claimed.account);
  let status: "executed" | "failed" | "blocked";
  let result: string;
  if (!writer) {
    status = "blocked";
    result = `No API connection for this account. Apply the change in the platform yourself. To enable it here: ${CONNECTION_REQUIREMENTS[claimed.account.platform] ?? "an API connection"}`;
  } else {
    try {
      const { reference } = await writer.setDailyBudget({
        organizationId,
        accountId: claimed.account.id,
        accountName: claimed.account.name,
        campaign: claimed.campaign,
        budgetMicros: claimed.proposedValueMicros,
        idempotencyKey: claimed.id,
      });
      status = "executed";
      result = `Applied by ${claimed.account.platform} (reference ${reference})`;
    } catch (error) {
      status = "failed";
      result =
        `The platform refused or did not answer; check the campaign before retrying: ${(error as Error).message}`.slice(
          0,
          500,
        );
    }
  }
  await withTenant(organizationId, async (tx) => {
    await tx.adChangeRequest.update({
      where: { id: claimed.id },
      data: { status, result, executedAt: status === "executed" ? new Date() : null },
    });
    await tx.auditLog.create({
      data: {
        organizationId,
        actorUserId: null,
        action: `ads.change_${status}`,
        targetType: "ad_change",
        targetId: claimed.id,
        metadata: { campaign: claimed.campaign },
      },
    });
    await notifyMembers(
      tx,
      organizationId,
      {
        kind: "ads.alert",
        title: `Budget change for “${claimed.campaign}”: ${status}`,
        body: result.slice(0, 280),
        link: `brands/${claimed.account.brandId}/ads?account=${claimed.accountId}`,
        sourceId: claimed.id,
      },
      { brandId: claimed.account.brandId },
    );
  });
  if (status === "failed") throw new NonRetryableJobError(result);
  return { status };
});
