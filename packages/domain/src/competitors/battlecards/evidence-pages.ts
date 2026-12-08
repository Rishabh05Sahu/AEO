import type { Tx } from "@acknowleg/db";
import { describePricingChange } from "../pricing/diff-pricing";
import type { PackContext } from "./evidence-pack";

const CHANGE_WINDOW_DAYS = 90;
const MAX_PLANS = 6;
const MAX_NAMES = 8;
const MAX_CHANGES = 5;

type Fact = { text: string; link: string | null };
const day = (d: Date) => d.toISOString().slice(0, 10);
const list = (names: string[]) =>
  names.slice(0, MAX_NAMES).join(", ") + (names.length > MAX_NAMES ? `, and ${names.length - MAX_NAMES} more` : "");

/** Facts from watched competitor pages: plans, features only they list, integrations, recent changes. */
export async function collectPageEvidence(tx: Tx, ctx: PackContext): Promise<Fact[]> {
  const { brandId, competitor } = ctx;
  const since = new Date(Date.now() - CHANGE_WINDOW_DAYS * 86_400_000);
  const [pages, groups, pricingChanges, factChanges] = await Promise.all([
    tx.competitorPage.findMany({
      where: { brandId, competitorId: competitor.id },
      select: {
        url: true,
        kind: true,
        pricingExtractions: {
          where: { status: "extracted" },
          orderBy: { snapshot: { fetchedAt: "desc" } },
          take: 1,
          include: { plans: { orderBy: { position: "asc" } } },
        },
        factExtractions: {
          where: { status: "extracted" },
          orderBy: { snapshot: { fetchedAt: "desc" } },
          take: 1,
          include: { facts: { where: { kind: "integration" } } },
        },
      },
    }),
    tx.featureGroup.findMany({
      where: { brandId },
      include: { members: { select: { competitorId: true, name: true } } },
    }),
    tx.pricingChange.findMany({
      where: { brandId, page: { competitorId: competitor.id }, detectedAt: { gte: since } },
      orderBy: { detectedAt: "desc" },
      take: MAX_CHANGES,
    }),
    tx.factChangeRecord.findMany({
      where: { brandId, page: { competitorId: competitor.id }, detectedAt: { gte: since } },
      orderBy: { detectedAt: "desc" },
      take: MAX_CHANGES,
    }),
  ]);
  const facts: Fact[] = [];

  for (const page of pages) {
    for (const plan of page.pricingExtractions[0]?.plans.slice(0, MAX_PLANS) ?? []) {
      const price = plan.priceText ? `"${plan.priceText}"` : "no price stated";
      facts.push({
        text: `${competitor.name}'s pricing page lists the plan "${plan.name}": ${price}.`,
        link: page.url,
      });
    }
    const integrations = page.factExtractions[0]?.facts.map((f) => f.name) ?? [];
    if (integrations.length) {
      facts.push({
        text: `${competitor.name}'s ${page.kind} page lists ${integrations.length} integrations, including ${list(integrations)}.`,
        link: page.url,
      });
    }
  }

  const mine = groups.filter((g) => g.members.some((m) => m.competitorId === competitor.id));
  const shared = mine.filter((g) => g.competitors >= 2);
  const only = mine.filter((g) => g.competitors < 2).map((g) => g.name);
  if (shared.length) {
    facts.push({
      text: `${competitor.name} shares these capabilities with other tracked competitors: ${list(shared.map((g) => g.name))}.`,
      link: `brands/${brandId}/competitors`,
    });
  }
  if (only.length) {
    facts.push({
      text: `Features only ${competitor.name} lists among tracked competitors: ${list(only)}.`,
      link: `brands/${brandId}/competitors`,
    });
  }

  for (const change of pricingChanges) {
    facts.push({
      text: `On ${day(change.detectedAt)}, ${competitor.name} pricing changed: ${describePricingChange(change)}.`,
      link: `brands/${brandId}/competitors`,
    });
  }
  for (const change of factChanges) {
    facts.push({
      text: `On ${day(change.detectedAt)}, ${competitor.name} ${change.change} the ${change.kind} "${change.name}" on its pages.`,
      link: `brands/${brandId}/competitors`,
    });
  }
  return facts;
}
