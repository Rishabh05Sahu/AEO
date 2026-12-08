import { withTenant } from "@acknowleg/db";
import { NonRetryableJobError, registerJob } from "@acknowleg/jobs";
import { attribute, ATTRIBUTION_MODEL, type Fact, type VisitForAttribution } from "./attribution";
import { attributeJob, MAX_ATTRIBUTED_CONTACTS } from "./revenue.schema";

const CHUNK = 5000;

/**
 * Recomputes every attribution fact of a brand from its CRM leads and the tracked visits of the
 * same people (joined by hashed email). Facts are replaced wholesale, so a lookback change or a
 * late identify() is reflected on the next run.
 */
export const attributeRegistration = registerJob(attributeJob, async ({ organizationId, input }) => {
  const { brandId } = input;
  const loaded = await withTenant(organizationId, async (tx) => {
    const site = await tx.trackingSite.findFirst({ where: { brandId }, select: { id: true, lookbackDays: true } });
    if (!site) return null;
    const contacts = await tx.revenueContact.findMany({
      where: { brandId },
      select: { id: true, identityHash: true, createdAtSource: true, selfReported: true },
      orderBy: { createdAtSource: "desc" },
      take: MAX_ATTRIBUTED_CONTACTS,
    });
    const visits = new Map<string, VisitForAttribution[]>();
    const hashes = [...new Set(contacts.map((c) => c.identityHash))];
    for (let i = 0; i < hashes.length; i += CHUNK) {
      const sessions = await tx.trackedSession.findMany({
        where: { siteId: site.id, visitor: { identityHash: { in: hashes.slice(i, i + CHUNK) } } },
        select: {
          id: true,
          startedAt: true,
          channel: true,
          aiEngine: true,
          landingPath: true,
          visitor: { select: { identityHash: true } },
        },
      });
      for (const s of sessions) {
        const key = s.visitor.identityHash!;
        visits.set(key, [...(visits.get(key) ?? []), s]);
      }
    }
    return { site, contacts, visits };
  });
  if (!loaded) throw new NonRetryableJobError("Tracking is not set up for this brand");

  const { site, contacts, visits } = loaded;
  const facts: (Fact & { contactId: string })[] = [];
  for (const c of contacts) {
    const fact = attribute(
      { createdAt: c.createdAtSource, selfReported: c.selfReported },
      visits.get(c.identityHash) ?? [],
      site.lookbackDays,
    );
    if (fact) facts.push({ ...fact, contactId: c.id });
  }
  await withTenant(organizationId, async (tx) => {
    await tx.attributionFact.deleteMany({ where: { brandId } });
    for (let i = 0; i < facts.length; i += CHUNK) {
      await tx.attributionFact.createMany({
        data: facts.slice(i, i + CHUNK).map((f) => ({
          organizationId,
          brandId,
          contactId: f.contactId,
          class: f.class,
          model: ATTRIBUTION_MODEL,
          lookbackDays: site.lookbackDays,
          aiEngine: f.aiEngine,
          sessionId: f.sessionId,
          landingPath: f.landingPath,
          evidence: f.evidence,
        })),
      });
    }
  });
  const count = (k: string) => facts.filter((f) => f.class === k).length;
  return {
    contacts: contacts.length,
    direct: count("direct"),
    assisted: count("assisted"),
    influenced: count("influenced"),
  };
});
