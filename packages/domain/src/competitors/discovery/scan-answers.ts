import { ENTITY_EXTRACTOR_VERSION, type EntityExtractor, type RawAnswer } from "@acknowleg/answer-engines";
import { withTenant } from "@acknowleg/db";
import { tenantKey } from "@acknowleg/storage";
import { ANSWER_ENGINE_CALL, recordUsage, remainingAnswerEngineCalls } from "../../usage";
import { loadRawAnswer, saveRawAnswer } from "../../visibility/raw-answer-store";
import { verifyEntities } from "./verify-entities";

export const DISCOVERY_WINDOW_DAYS = 30;
/** Answers scanned per run; bounds cost and run time. */
export const SCAN_BATCH = 25;

export type ScanOutcome = "scanned" | "failed" | "budget_exhausted";

/** Names the brand and every tracked competitor goes by (never suggested), and what the brand sells. */
export async function brandContext(
  organizationId: string,
  brandId: string,
): Promise<{ known: string[]; category: string | null }> {
  const brand = await withTenant(organizationId, (tx) =>
    tx.brand.findFirstOrThrow({
      where: { id: brandId, organizationId },
      select: {
        name: true,
        aliases: true,
        domain: true,
        description: true,
        competitors: { select: { name: true, aliases: true, domain: true } },
      },
    }),
  );
  const known = [brand, ...brand.competitors].flatMap((e) => [
    e.name,
    ...e.aliases,
    ...(e.domain ? [e.domain.split(".")[0]!] : []),
  ]);
  return { known, category: brand.description };
}

/** Newest answers in the window that were not scanned yet (or whose scan failed). */
export async function unscannedSnapshots(organizationId: string, brandId: string, limit: number) {
  const since = new Date(Date.now() - DISCOVERY_WINDOW_DAYS * 86_400_000);
  return withTenant(organizationId, (tx) =>
    tx.answerSnapshot.findMany({
      where: {
        organizationId,
        brandId,
        collectedAt: { gte: since },
        OR: [{ entityScan: null }, { entityScan: { status: "failed" } }],
      },
      orderBy: { collectedAt: "desc" },
      take: limit,
      select: { id: true, answerText: true },
    }),
  );
}

/** Lists companies named in one answer and stores the verified ones. A retry reuses the stored response. */
export async function scanAnswer(
  organizationId: string,
  brandId: string,
  snapshot: { id: string; answerText: string },
  context: { known: string[]; category: string | null },
  extractor: EntityExtractor,
  jobRunId: string,
): Promise<ScanOutcome> {
  const key = tenantKey(organizationId, "entities", `${snapshot.id}.json`);
  let raw: RawAnswer | null = await loadRawAnswer(key);
  const base = { organizationId, brandId, snapshotId: snapshot.id, extractorVersion: ENTITY_EXTRACTOR_VERSION };
  try {
    if (!raw) {
      const remaining = await withTenant(organizationId, (tx) => remainingAnswerEngineCalls(tx, organizationId));
      if (remaining <= 0) return "budget_exhausted";
      raw = await extractor.extract({ answerText: snapshot.answerText, ...context });
      await saveRawAnswer(key, raw);
      const { usage } = extractor.parse(raw);
      const provider = raw.engine;
      const model = raw.model;
      await withTenant(organizationId, (tx) =>
        recordUsage(tx, organizationId, {
          meter: ANSWER_ENGINE_CALL,
          provider,
          model,
          inputTokens: usage.inputTokens,
          outputTokens: usage.outputTokens,
          jobRunId,
        }),
      );
    }
    const verified = verifyEntities(snapshot.answerText, extractor.parse(raw).entities, context.known);
    const row = {
      status: "scanned",
      found: verified.entities.length,
      dropped: verified.dropped,
      errorMessage: null,
      engine: raw.engine,
      model: raw.model,
    };
    await withTenant(organizationId, async (tx) => {
      const scan = await tx.answerEntityScan.upsert({
        where: { snapshotId: snapshot.id },
        create: { ...base, ...row },
        update: row,
      });
      await tx.answerEntity.createMany({
        data: verified.entities.map((e) => ({
          ...e,
          organizationId,
          brandId,
          scanId: scan.id,
          snapshotId: snapshot.id,
        })),
      });
    });
    return "scanned";
  } catch (error) {
    const message = (error instanceof Error ? error.message : String(error)).slice(0, 500);
    const row = {
      status: "failed",
      found: 0,
      dropped: 0,
      errorMessage: message,
      engine: extractor.engine,
      model: "unknown",
    };
    await withTenant(organizationId, (tx) =>
      tx.answerEntityScan.upsert({ where: { snapshotId: snapshot.id }, create: { ...base, ...row }, update: row }),
    );
    return "failed";
  }
}
