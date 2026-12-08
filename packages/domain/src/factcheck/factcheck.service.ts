import { getClaimChecker } from "@acknowleg/answer-engines";
import { isUuid, notFound, validationFailed } from "@acknowleg/core";
import { withTenant } from "@acknowleg/db";
import { enqueueJob, type JobQueue } from "@acknowleg/jobs";
import { assertPermission, type TenantContext } from "@acknowleg/tenancy";
import { z } from "zod";
import { recordAudit } from "../audit";
import { requireBrand } from "../brands/brand.service";
import { parseInput } from "../shared/parse-input";
import { checkAnswersJob } from "./factcheck.schema";
import { SEVERITY_ORDER, type Severity } from "./severity";

const DEDUPE_WINDOW_MS = 60_000;

/**
 * Claims with how often answers supported or contradicted them, issues (open first, by severity),
 * and how many answers were checked. All counts are from verified findings.
 */
export async function getFactCheck(ctx: TenantContext, brandId: string) {
  assertPermission(ctx, "brand:read");
  return withTenant(ctx.organizationId, async (tx) => {
    await requireBrand(tx, ctx, brandId);
    const [claims, findings, issues, checked, latest] = await Promise.all([
      tx.brandClaim.findMany({ where: { brandId }, orderBy: [{ isActive: "desc" }, { createdAt: "asc" }] }),
      tx.claimFinding.groupBy({ by: ["claimId", "verdict"], where: { brandId }, _count: { _all: true } }),
      tx.factIssue.findMany({
        where: { brandId },
        include: { claim: { select: { type: true, text: true, sourceUrl: true } } },
      }),
      tx.claimCheck.count({ where: { brandId, status: "checked" } }),
      tx.jobRun.findFirst({
        where: {
          organizationId: ctx.organizationId,
          jobName: checkAnswersJob.name,
          input: { path: ["brandId"], equals: brandId },
        },
        orderBy: { createdAt: "desc" },
        select: { status: true, createdAt: true },
      }),
    ]);
    const count = (claimId: string, verdict: string) =>
      findings.find((f) => f.claimId === claimId && f.verdict === verdict)?._count._all ?? 0;
    const statusOrder = { open: 0, resolved: 1, dismissed: 2 } as const;
    return {
      available: getClaimChecker() !== null,
      checkedAnswers: checked,
      latestBackfill: latest,
      claims: claims.map((c) => ({
        ...c,
        supported: count(c.id, "supports"),
        contradicted: count(c.id, "contradicts"),
      })),
      issues: issues.sort(
        (a, b) =>
          statusOrder[a.status] - statusOrder[b.status] ||
          SEVERITY_ORDER[a.severity as Severity] - SEVERITY_ORDER[b.severity as Severity] ||
          b.lastSeenAt.getTime() - a.lastSeenAt.getTime(),
      ),
    };
  });
}

/** Marks an issue resolved (e.g. after fixing a source page) or dismissed (not actually wrong). */
export async function setIssueStatus(ctx: TenantContext, brandId: string, issueId: string, input: unknown) {
  assertPermission(ctx, "brand:write");
  const { status } = parseInput(z.object({ status: z.enum(["open", "resolved", "dismissed"]) }), input);
  return withTenant(ctx.organizationId, async (tx) => {
    await requireBrand(tx, ctx, brandId);
    const issue = isUuid(issueId) ? await tx.factIssue.findFirst({ where: { id: issueId, brandId } }) : null;
    if (!issue) throw notFound("Issue");
    const updated = await tx.factIssue.update({
      where: { id: issue.id },
      data: {
        status,
        decidedById: status === "open" ? null : ctx.userId,
        decidedAt: status === "open" ? null : new Date(),
      },
    });
    await recordAudit(tx, ctx, { action: `factcheck.issue_${status}`, targetType: "fact_issue", targetId: issue.id });
    return updated;
  });
}

/** Checks recent answers against the current claims (e.g. right after adding claims). */
export async function requestClaimCheck(ctx: TenantContext, queue: JobQueue, brandId: string) {
  assertPermission(ctx, "brand:write");
  if (!getClaimChecker()) throw validationFailed("No AI model is configured to check claims");
  await withTenant(ctx.organizationId, (tx) => requireBrand(tx, ctx, brandId));
  const bucket = Math.floor(Date.now() / DEDUPE_WINDOW_MS);
  const { jobRun, deduplicated } = await enqueueJob(
    queue,
    checkAnswersJob,
    { brandId },
    { organizationId: ctx.organizationId, createdById: ctx.userId, idempotencyKey: `${brandId}:${bucket}` },
  );
  if (!deduplicated) {
    await withTenant(ctx.organizationId, (tx) =>
      recordAudit(tx, ctx, { action: "factcheck.check_requested", targetType: "brand", targetId: brandId }),
    );
  }
  return jobRun;
}
