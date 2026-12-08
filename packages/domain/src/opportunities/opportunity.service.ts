import { conflict, isUuid, notFound } from "@acknowleg/core";
import { withTenant, type Tx } from "@acknowleg/db";
import { enqueueJob, type JobQueue } from "@acknowleg/jobs";
import { assertPermission, type TenantContext } from "@acknowleg/tenancy";
import { z } from "zod";
import { recordAudit } from "../audit";
import { requireBrand } from "../brands/brand.service";
import { parseInput } from "../shared/parse-input";
import type { EvidenceLink, MetricDefinition } from "./detect/types";
import { detectOpportunitiesJob, opportunityDecisionSchema } from "./opportunities.schema";

const DEDUPE_WINDOW_MS = 60_000;
const STATUS_ORDER = ["open", "snoozed", "converted", "dismissed", "resolved"];

const evidenceSchema = z.array(z.object({ label: z.string(), link: z.string().nullable() }));
export const parseOpportunityEvidence = (value: unknown): EvidenceLink[] => evidenceSchema.parse(value);
export const parseMetric = (value: unknown) => (value ? (value as MetricDefinition) : null);

export async function requireOpportunity(tx: Tx, brandId: string, opportunityId: string) {
  const opportunity = isUuid(opportunityId)
    ? await tx.opportunity.findFirst({ where: { id: opportunityId, brandId } })
    : null;
  if (!opportunity) throw notFound("Opportunity");
  return opportunity;
}

/** The brand's opportunities, open first, highest score first, plus the last detection run. */
export async function listOpportunities(ctx: TenantContext, brandId: string) {
  assertPermission(ctx, "brand:read");
  return withTenant(ctx.organizationId, async (tx) => {
    await requireBrand(tx, ctx, brandId);
    const [rows, lastRun] = await Promise.all([
      tx.opportunity.findMany({ where: { brandId }, orderBy: [{ score: "desc" }, { lastSeenAt: "desc" }], take: 300 }),
      tx.jobRun.findFirst({
        where: {
          organizationId: ctx.organizationId,
          jobName: detectOpportunitiesJob.name,
          input: { path: ["brandId"], equals: brandId },
        },
        orderBy: { createdAt: "desc" },
        select: { status: true, createdAt: true, finishedAt: true },
      }),
    ]);
    const opportunities = rows
      .map((o) => ({ ...o, evidence: parseOpportunityEvidence(o.evidence), metric: parseMetric(o.metric) }))
      .sort((a, b) => STATUS_ORDER.indexOf(a.status) - STATUS_ORDER.indexOf(b.status));
    return { opportunities, lastRun };
  });
}

/** Runs the detectors now (they also run daily for brands with active monitoring). */
export async function requestDetection(ctx: TenantContext, queue: JobQueue, brandId: string) {
  assertPermission(ctx, "project:write");
  await withTenant(ctx.organizationId, (tx) => requireBrand(tx, ctx, brandId));
  const bucket = Math.floor(Date.now() / DEDUPE_WINDOW_MS);
  const { jobRun } = await enqueueJob(
    queue,
    detectOpportunitiesJob,
    { brandId },
    { organizationId: ctx.organizationId, createdById: ctx.userId, idempotencyKey: `${brandId}:${bucket}` },
  );
  return jobRun;
}

/** Dismiss (stays dismissed even if detected again), snooze for N days, or reopen. */
export async function decideOpportunity(ctx: TenantContext, brandId: string, opportunityId: string, input: unknown) {
  assertPermission(ctx, "project:write");
  const decision = parseInput(opportunityDecisionSchema, input);
  return withTenant(ctx.organizationId, async (tx) => {
    await requireBrand(tx, ctx, brandId);
    const opportunity = await requireOpportunity(tx, brandId, opportunityId);
    if (opportunity.status === "converted") throw conflict("This opportunity already has a project");
    const data =
      decision.action === "dismiss"
        ? { status: "dismissed" as const, snoozedUntil: null }
        : decision.action === "snooze"
          ? { status: "snoozed" as const, snoozedUntil: new Date(Date.now() + decision.days * 86_400_000) }
          : { status: "open" as const, snoozedUntil: null };
    await tx.opportunity.update({ where: { id: opportunity.id }, data: { ...data, decidedById: ctx.userId } });
    await recordAudit(tx, ctx, {
      action: `opportunity.${decision.action}`,
      targetType: "opportunity",
      targetId: opportunity.id,
      metadata: { type: opportunity.type },
    });
  });
}
