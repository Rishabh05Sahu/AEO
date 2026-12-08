import {
  FACT_EXTRACTOR_VERSION,
  getFactExtractor,
  MAX_PRICING_LINES,
  type PageFactExtractor,
} from "@acknowleg/answer-engines";
import { withTenant } from "@acknowleg/db";
import { getStorage, tenantKey } from "@acknowleg/storage";
import { notifyMembers } from "../../notifications";
import { meteredModelCall } from "../model-call";
import { diffFacts, verifyFacts, type FactDiffEntry, type VerifiedFact } from "./verify-facts";

/** Page kinds whose snapshots are read for features and integrations. */
export const FACT_PAGE_KINDS = ["features", "integrations"] as const;

export type FactOutcome =
  | { status: "extracted" | "no_facts"; facts: number; changes: number }
  | { status: "already_extracted" | "not_applicable" | "not_configured" | "budget_exhausted" | "missing" };

const describe = (e: FactDiffEntry) => `${e.change === "added" ? "Added" : "Removed"} ${e.kind} "${e.name}"`;

/**
 * Reads features and integrations from one snapshot, verifies each against its cited line, and
 * records changes against the page's previous extraction (only when both found facts).
 */
export async function extractSnapshotFacts(
  organizationId: string,
  snapshotId: string,
  jobRunId: string,
  extractor: PageFactExtractor | null = getFactExtractor(),
): Promise<FactOutcome> {
  const snapshot = await withTenant(organizationId, (tx) =>
    tx.competitorPageSnapshot.findFirst({
      where: { id: snapshotId, organizationId },
      include: {
        facts: { select: { status: true } },
        page: { select: { kind: true, brandId: true, competitorId: true, competitor: { select: { name: true } } } },
      },
    }),
  );
  if (!snapshot) return { status: "missing" };
  if (!(FACT_PAGE_KINDS as readonly string[]).includes(snapshot.page.kind)) return { status: "not_applicable" };
  if (snapshot.facts && snapshot.facts.status !== "failed") return { status: "already_extracted" };
  if (!extractor) return { status: "not_configured" };

  const { page } = snapshot;
  const base = {
    organizationId,
    brandId: page.brandId,
    pageId: snapshot.pageId,
    competitorId: page.competitorId,
    snapshotId,
  };
  const lines = new TextDecoder()
    .decode((await getStorage().get(snapshot.textKey)) ?? new Uint8Array())
    .split("\n")
    .slice(0, MAX_PRICING_LINES);
  let verified: { facts: VerifiedFact[]; dropped: number };
  let raw;
  try {
    raw = await meteredModelCall({
      organizationId,
      jobRunId,
      storageKey: tenantKey(organizationId, "facts", `${snapshotId}.json`),
      call: () => extractor.extract({ competitorName: page.competitor.name, lines }),
      usage: (r) => extractor.parse(r).usage,
    });
    if (!raw) return { status: "budget_exhausted" };
    verified = verifyFacts(lines, extractor.parse(raw).facts);
  } catch (error) {
    const row = {
      status: "failed",
      factsFound: 0,
      dropped: 0,
      errorMessage: String(error instanceof Error ? error.message : error).slice(0, 500),
      engine: extractor.engine,
      model: "unknown",
      extractorVersion: FACT_EXTRACTOR_VERSION,
    };
    await withTenant(organizationId, (tx) =>
      tx.factExtraction.upsert({ where: { snapshotId }, create: { ...base, ...row }, update: row }),
    );
    throw error;
  }

  const status = verified.facts.length ? "extracted" : "no_facts";
  return withTenant(organizationId, async (tx) => {
    const row = {
      status,
      factsFound: verified.facts.length,
      dropped: verified.dropped,
      errorMessage: null,
      engine: raw.engine,
      model: raw.model,
      extractorVersion: FACT_EXTRACTOR_VERSION,
    };
    const extraction = await tx.factExtraction.upsert({
      where: { snapshotId },
      create: { ...base, ...row },
      update: row,
    });
    await tx.pageFact.createMany({
      data: verified.facts.map((f) => ({ ...f, organizationId, extractionId: extraction.id })),
    });

    const previous = await tx.factExtraction.findFirst({
      where: {
        pageId: snapshot.pageId,
        status: "extracted",
        id: { not: extraction.id },
        snapshot: { fetchedAt: { lt: snapshot.fetchedAt } },
      },
      orderBy: { snapshot: { fetchedAt: "desc" } },
      include: { facts: true },
    });
    const entries = previous && verified.facts.length ? diffFacts(previous.facts, verified.facts) : [];
    if (previous && entries.length) {
      await tx.factChangeRecord.createMany({
        data: entries.map((e) => ({
          organizationId,
          brandId: page.brandId,
          pageId: snapshot.pageId,
          beforeExtractionId: previous.id,
          afterExtractionId: extraction.id,
          ...e,
        })),
      });
      await notifyMembers(
        tx,
        organizationId,
        {
          kind: "competitor.features_changed",
          title: `${page.competitor.name} changed its features or integrations`,
          body:
            entries.slice(0, 3).map(describe).join("; ") +
            (entries.length > 3 ? `; and ${entries.length - 3} more` : ""),
          link: `brands/${page.brandId}/competitors`,
          sourceId: extraction.id,
        },
        { brandId: page.brandId },
      );
    }
    return { status, facts: verified.facts.length, changes: entries.length } as const;
  });
}
