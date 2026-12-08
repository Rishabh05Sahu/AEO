import { withTenant, type CompetitorPageSnapshot } from "@acknowleg/db";
import { notifyMembers } from "../../notifications";
import { describePricingChange, diffPricing, type PlanPrice } from "./diff-pricing";
import type { ParsedPrice } from "./parse-price";
import type { VerifiedPlan } from "./verify-plans";

interface Provenance {
  engine: string;
  model: string;
  extractorVersion: string;
}

type SnapshotWithPage = CompetitorPageSnapshot & { page: { competitor: { name: string } } };

const toPlanPrice = (plan: {
  name: string;
  priceText: string | null;
  kind: string;
  amount: { toNumber(): number } | null;
  currency: string | null;
  period: string | null;
  perUnit: string | null;
}): PlanPrice => ({
  name: plan.name,
  priceText: plan.priceText,
  price: {
    kind: plan.kind as ParsedPrice["kind"],
    amount: plan.amount?.toNumber() ?? null,
    currency: plan.currency as ParsedPrice["currency"],
    period: plan.period as ParsedPrice["period"],
    perUnit: plan.perUnit,
  },
});

/**
 * Stores an extraction and its plans, then compares it with the page's previous successful
 * extraction. Changes are recorded only when both sides found plans: a page that suddenly yields
 * none is far more likely a layout change than every plan being withdrawn.
 */
export async function recordPricing(
  organizationId: string,
  snapshot: SnapshotWithPage,
  verified: { plans: VerifiedPlan[]; dropped: number },
  provenance: Provenance,
) {
  return withTenant(organizationId, async (tx) => {
    const page = await tx.competitorPage.findUniqueOrThrow({
      where: { id: snapshot.pageId },
      select: { brandId: true },
    });
    const status = verified.plans.length ? "extracted" : "no_plans";
    const data = {
      status,
      plansFound: verified.plans.length,
      dropped: verified.dropped,
      errorMessage: null,
      ...provenance,
    };
    const extraction = await tx.pricingExtraction.upsert({
      where: { snapshotId: snapshot.id },
      create: { ...data, organizationId, brandId: page.brandId, pageId: snapshot.pageId, snapshotId: snapshot.id },
      update: data,
    });
    await tx.pricingPlan.createMany({
      data: verified.plans.map((plan, position) => ({
        organizationId,
        extractionId: extraction.id,
        position,
        name: plan.name,
        priceText: plan.priceText,
        kind: plan.price.kind,
        amount: plan.price.amount,
        currency: plan.price.currency,
        period: plan.price.period,
        perUnit: plan.price.perUnit,
        evidenceLines: plan.evidenceLines,
      })),
    });

    const previous = await tx.pricingExtraction.findFirst({
      where: {
        pageId: snapshot.pageId,
        status: "extracted",
        id: { not: extraction.id },
        snapshot: { fetchedAt: { lt: snapshot.fetchedAt } },
      },
      orderBy: { snapshot: { fetchedAt: "desc" } },
      include: { plans: { orderBy: { position: "asc" } } },
    });
    if (!previous || verified.plans.length === 0) return { status, plans: verified.plans.length, changes: 0 } as const;

    const entries = diffPricing(
      previous.plans.map(toPlanPrice),
      verified.plans.map((p) => ({ ...p })),
    );
    if (entries.length === 0) return { status, plans: verified.plans.length, changes: 0 } as const;
    await tx.pricingChange.createMany({
      data: entries.map((entry) => ({
        organizationId,
        brandId: page.brandId,
        pageId: snapshot.pageId,
        beforeExtractionId: previous.id,
        afterExtractionId: extraction.id,
        ...entry,
      })),
    });
    await notifyMembers(
      tx,
      organizationId,
      {
        kind: "competitor.pricing_changed",
        title: `${snapshot.page.competitor.name} changed its pricing`,
        body:
          entries.slice(0, 3).map(describePricingChange).join("; ") +
          (entries.length > 3 ? `; and ${entries.length - 3} more` : ""),
        link: `brands/${page.brandId}/competitors`,
        sourceId: extraction.id,
      },
      { brandId: page.brandId },
    );
    return { status, plans: verified.plans.length, changes: entries.length } as const;
  });
}
