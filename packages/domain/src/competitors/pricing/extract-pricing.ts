import {
  getPricingExtractor,
  MAX_PRICING_LINES,
  PRICING_EXTRACTOR_VERSION,
  type PricingExtractor,
  type RawAnswer,
} from "@acknowleg/answer-engines";
import { withTenant } from "@acknowleg/db";
import { getStorage, tenantKey } from "@acknowleg/storage";
import { meteredModelCall } from "../model-call";
import { recordPricing } from "./record-pricing";
import { verifyPlans } from "./verify-plans";

export type PricingOutcome =
  | { status: "extracted" | "no_plans"; plans: number; changes: number }
  | { status: "already_extracted" | "not_pricing" | "not_configured" | "budget_exhausted" | "missing" };

/**
 * Reads plans and prices from one pricing-page snapshot and records plan-level changes against
 * the page's previous extraction. Idempotent per snapshot; a failed extraction can be retried.
 */
export async function extractSnapshotPricing(
  organizationId: string,
  snapshotId: string,
  jobRunId: string,
  extractor: PricingExtractor | null = getPricingExtractor(),
): Promise<PricingOutcome> {
  const snapshot = await withTenant(organizationId, (tx) =>
    tx.competitorPageSnapshot.findFirst({
      where: { id: snapshotId, organizationId },
      include: {
        pricing: { select: { status: true } },
        page: { select: { kind: true, competitor: { select: { name: true } } } },
      },
    }),
  );
  if (!snapshot) return { status: "missing" };
  if (snapshot.page.kind !== "pricing") return { status: "not_pricing" };
  if (snapshot.pricing && snapshot.pricing.status !== "failed") return { status: "already_extracted" };
  if (!extractor) return { status: "not_configured" };

  const bytes = await getStorage().get(snapshot.textKey);
  const lines = new TextDecoder()
    .decode(bytes ?? new Uint8Array())
    .split("\n")
    .slice(0, MAX_PRICING_LINES);
  const request = { competitorName: snapshot.page.competitor.name, lines };
  let raw: RawAnswer | null;
  let verified: ReturnType<typeof verifyPlans>;
  try {
    raw = await meteredModelCall({
      organizationId,
      jobRunId,
      storageKey: tenantKey(organizationId, "pricing", `${snapshotId}.json`),
      call: () => extractor.extract(request),
      usage: (r) => extractor.parse(r).usage,
    });
    if (!raw) return { status: "budget_exhausted" };
    verified = verifyPlans(lines, extractor.parse(raw).plans);
  } catch (error) {
    await recordFailure(organizationId, snapshot, extractor, error);
    throw error;
  }
  return recordPricing(organizationId, snapshot, verified, {
    engine: raw.engine,
    model: raw.model,
    extractorVersion: PRICING_EXTRACTOR_VERSION,
  });
}

/** Leaves a "failed" extraction so people see it and can retry; plans are never guessed. */
async function recordFailure(
  organizationId: string,
  snapshot: { id: string; pageId: string },
  extractor: PricingExtractor,
  error: unknown,
) {
  const message = (error instanceof Error ? error.message : String(error)).slice(0, 500);
  await withTenant(organizationId, async (tx) => {
    const page = await tx.competitorPage.findUniqueOrThrow({
      where: { id: snapshot.pageId },
      select: { brandId: true },
    });
    const data = {
      status: "failed",
      plansFound: 0,
      dropped: 0,
      errorMessage: message,
      engine: extractor.engine,
      model: "unknown",
      extractorVersion: PRICING_EXTRACTOR_VERSION,
    };
    await tx.pricingExtraction.upsert({
      where: { snapshotId: snapshot.id },
      create: { ...data, organizationId, brandId: page.brandId, pageId: snapshot.pageId, snapshotId: snapshot.id },
      update: data,
    });
  });
}
