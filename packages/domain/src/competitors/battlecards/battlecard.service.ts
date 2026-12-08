import { BATTLECARD_SECTIONS, getBattlecardWriter, type BattlecardSection } from "@acknowleg/answer-engines";
import { isUuid, notFound, validationFailed } from "@acknowleg/core";
import { withTenant } from "@acknowleg/db";
import { enqueueJob, type JobQueue } from "@acknowleg/jobs";
import { assertPermission, type TenantContext } from "@acknowleg/tenancy";
import { z } from "zod";
import { recordAudit } from "../../audit";
import { requireBrand } from "../../brands/brand.service";
import { battlecardJob } from "./battlecard.job";

const DEDUPE_WINDOW_MS = 60_000;

const evidenceSchema = z.array(z.object({ id: z.string(), text: z.string(), link: z.string().nullable() }));
const bulletsSchema = z.array(
  z.object({ section: z.enum(BATTLECARD_SECTIONS), text: z.string(), cites: z.array(z.string()) }),
);
const droppedSchema = z.record(z.string(), z.number());

async function requireCompetitor(ctx: TenantContext, brandId: string, competitorId: string) {
  return withTenant(ctx.organizationId, async (tx) => {
    await requireBrand(tx, ctx, brandId);
    const competitor = isUuid(competitorId)
      ? await tx.competitor.findFirst({ where: { id: competitorId, brandId }, select: { id: true, name: true } })
      : null;
    if (!competitor) throw notFound("Competitor");
    return competitor;
  });
}

/** Queues a new battlecard for a competitor (the previous ones are kept as history). */
export async function requestBattlecard(ctx: TenantContext, queue: JobQueue, brandId: string, competitorId: string) {
  assertPermission(ctx, "brand:write");
  if (!getBattlecardWriter()) throw validationFailed("No AI model is configured to write battlecards");
  const competitor = await requireCompetitor(ctx, brandId, competitorId);
  const bucket = Math.floor(Date.now() / DEDUPE_WINDOW_MS);
  const { jobRun, deduplicated } = await enqueueJob(
    queue,
    battlecardJob,
    { competitorId: competitor.id, requestedById: ctx.userId },
    { organizationId: ctx.organizationId, createdById: ctx.userId, idempotencyKey: `${competitor.id}:${bucket}` },
  );
  if (!deduplicated) {
    await withTenant(ctx.organizationId, (tx) =>
      recordAudit(tx, ctx, {
        action: "competitor.battlecard_requested",
        targetType: "competitor",
        targetId: competitor.id,
      }),
    );
  }
  return jobRun;
}

/** The newest battlecard for a competitor, with bullets grouped by section and the evidence they cite. */
export async function getBattlecard(ctx: TenantContext, brandId: string, competitorId: string) {
  assertPermission(ctx, "brand:read");
  const competitor = await requireCompetitor(ctx, brandId, competitorId);
  return withTenant(ctx.organizationId, async (tx) => {
    const [card, latestRun] = await Promise.all([
      tx.battlecard.findFirst({ where: { competitorId: competitor.id }, orderBy: { createdAt: "desc" } }),
      tx.jobRun.findFirst({
        where: {
          organizationId: ctx.organizationId,
          jobName: battlecardJob.name,
          input: { path: ["competitorId"], equals: competitor.id },
        },
        orderBy: { createdAt: "desc" },
        select: { status: true, createdAt: true },
      }),
    ]);
    const bullets = card ? bulletsSchema.parse(card.bullets) : [];
    const sections = BATTLECARD_SECTIONS.map((section: BattlecardSection) => ({
      section,
      bullets: bullets.filter((b) => b.section === section),
    })).filter((s) => s.bullets.length > 0);
    return {
      available: getBattlecardWriter() !== null,
      competitor,
      latestRun,
      card: card
        ? {
            id: card.id,
            status: card.status,
            createdAt: card.createdAt,
            engine: card.engine,
            model: card.model,
            writerVersion: card.writerVersion,
            evidence: evidenceSchema.parse(card.evidence),
            sections,
            dropped: droppedSchema.parse(card.dropped),
          }
        : null,
    };
  });
}
