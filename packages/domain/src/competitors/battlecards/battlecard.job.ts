import { BATTLECARD_WRITER_VERSION, getBattlecardWriter } from "@acknowleg/answer-engines";
import { withTenant, type Prisma } from "@acknowleg/db";
import { defineJob, NonRetryableJobError, registerJob } from "@acknowleg/jobs";
import { tenantKey } from "@acknowleg/storage";
import { z } from "zod";
import { meteredModelCall } from "../model-call";
import { buildEvidencePack } from "./evidence-pack";
import { verifyBattlecard } from "./verify-battlecard";

/** Plain data (arrays of plain objects) as a Prisma JSON value. */
const toJson = (value: unknown) => value as Prisma.InputJsonValue;

/** A battlecard needs at least this many facts; with fewer, the model would have nothing to cite. */
export const MIN_EVIDENCE = 3;

/** Builds the evidence pack, has the model write cited bullets, verifies them and stores the card. */
export const battlecardJob = defineJob({
  name: "competitors.battlecard",
  input: z.object({ competitorId: z.uuid(), requestedById: z.uuid().nullable() }),
  retryLimit: 1,
  retryDelaySeconds: 60,
  timeoutSeconds: 180,
  concurrency: 2,
});

export const battlecardRegistration = registerJob(battlecardJob, async (ctx) => {
  const writer = getBattlecardWriter();
  if (!writer) throw new NonRetryableJobError("No AI model is configured to write battlecards");
  const { organizationId, input } = ctx;
  const context = await withTenant(organizationId, async (tx) => {
    const competitor = await tx.competitor.findFirst({
      where: { id: input.competitorId, organizationId },
      select: { id: true, name: true, brandId: true, brand: { select: { name: true } } },
    });
    if (!competitor) return null;
    const pack = await buildEvidencePack(tx, {
      organizationId,
      brandId: competitor.brandId,
      brandName: competitor.brand.name,
      competitor: { id: competitor.id, name: competitor.name },
    });
    return { competitor, pack };
  });
  if (!context) throw new NonRetryableJobError("Competitor no longer exists");
  const { competitor, pack } = context;
  const base = {
    organizationId,
    brandId: competitor.brandId,
    competitorId: competitor.id,
    evidence: toJson(pack),
    writerVersion: BATTLECARD_WRITER_VERSION,
    createdById: input.requestedById,
  };

  if (pack.length < MIN_EVIDENCE) {
    await withTenant(organizationId, (tx) =>
      tx.battlecard.create({
        data: {
          ...base,
          status: "insufficient_evidence",
          bullets: [],
          dropped: {},
          engine: writer.engine,
          model: "none",
        },
      }),
    );
    return { status: "insufficient_evidence", evidence: pack.length };
  }

  const raw = await meteredModelCall({
    organizationId,
    jobRunId: ctx.jobRunId,
    storageKey: tenantKey(organizationId, "battlecards", `${ctx.jobRunId}.json`),
    call: () =>
      writer.write({
        brandName: competitor.brand.name,
        competitorName: competitor.name,
        evidence: pack.map(({ id, text }) => ({ id, text })),
      }),
    usage: (r) => writer.parse(r).usage,
  });
  if (!raw) throw new NonRetryableJobError("Monthly answer-engine call limit reached");
  const verified = verifyBattlecard(pack, writer.parse(raw).bullets);
  await withTenant(organizationId, (tx) =>
    tx.battlecard.create({
      data: {
        ...base,
        status: "ready",
        bullets: toJson(verified.bullets),
        dropped: toJson(verified.dropped),
        engine: raw.engine,
        model: raw.model,
      },
    }),
  );
  return { status: "ready", evidence: pack.length, bullets: verified.bullets.length, dropped: verified.dropped };
});
