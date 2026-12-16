import { withTenant } from "@statwide/db";
import { can, resolveTenantById } from "@statwide/tenancy";
import { listMyOrganizations } from "../organizations/organization.service";

const DAY_MS = 86_400_000;
export const AGENCY_DAYS = 30;
/** Organizations and brands shown; an agency with more opens each organization instead. */
const MAX_ORGANIZATIONS = 50;
const MAX_BRANDS = 20;

export interface AgencyBrandRow {
  organizationSlug: string;
  organizationName: string;
  brandId: string;
  brandName: string;
  answers: number;
  /** Active tracked prompts (0 means monitoring is not set up yet). */
  prompts: number;
  /** Share of the period's answers that mention the brand; null without answers. */
  mentionRate: number | null;
  /** Null when this member may not see revenue data in that organization. */
  aiVisits: number | null;
  aiLeads: number | null;
}

/**
 * A17 agency view: every brand in every organization the person belongs to, with the last 30
 * days of AI visibility and (where they may see it) AI visits and leads. Each organization is
 * read in its own tenant context with the person's own role there, so nothing beyond what they
 * could open one by one is shown.
 */
export async function getAgencyOverview(
  userId: string,
  now = new Date(),
  options: { organizationId?: string } = {},
): Promise<AgencyBrandRow[]> {
  const since = new Date(now.getTime() - AGENCY_DAYS * DAY_MS);
  const organizations = (await listMyOrganizations(userId))
    .filter((o) => !options.organizationId || o.id === options.organizationId)
    .slice(0, MAX_ORGANIZATIONS);
  const rows: AgencyBrandRow[] = [];
  for (const org of organizations) {
    const ctx = await resolveTenantById(userId, org.id).catch(() => null);
    if (!ctx || !can(ctx, "visibility:read")) continue;
    const revenue = can(ctx, "revenue:read");
    const brandRows = await withTenant(org.id, async (tx) => {
      const brands = await tx.brand.findMany({
        where: { organizationId: org.id },
        orderBy: { name: "asc" },
        take: MAX_BRANDS,
        select: { id: true, name: true, trackingSite: { select: { id: true } } },
      });
      return Promise.all(
        brands.map(async (b) => {
          const [answers, mentioned, prompts, aiVisits, aiLeads] = await Promise.all([
            tx.answerSnapshot.count({ where: { brandId: b.id, collectedAt: { gte: since } } }),
            tx.answerSnapshot.count({
              where: { brandId: b.id, collectedAt: { gte: since }, mentions: { some: { competitorId: null } } },
            }),
            tx.prompt.count({ where: { brandId: b.id, isActive: true } }),
            revenue && b.trackingSite
              ? tx.trackedSession.count({
                  where: { siteId: b.trackingSite.id, channel: "ai", startedAt: { gte: since } },
                })
              : null,
            revenue
              ? tx.lead.count({
                  where: { brandId: b.id, channel: "ai", status: { not: "spam" }, createdAt: { gte: since } },
                })
              : null,
          ]);
          return {
            organizationSlug: org.slug,
            organizationName: org.name,
            brandId: b.id,
            brandName: b.name,
            answers,
            prompts,
            mentionRate: answers ? Math.round((mentioned / answers) * 1000) / 1000 : null,
            aiVisits,
            aiLeads,
          };
        }),
      );
    });
    rows.push(...brandRows);
  }
  return rows;
}
