import { forbidden, notFound } from "@acknowleg/core";
import { withTenant, withTrackingKey } from "@acknowleg/db";
import { enqueueJob, type JobQueue } from "@acknowleg/jobs";
import { parseInput } from "../shared/parse-input";
import { CHANNEL_RULES_VERSION, classifyVisit, namesSource, type Classified } from "./channel";
import { identityHash } from "./identity";
import { attributeJob, collectSchema, SESSION_GAP_MS } from "./revenue.schema";

const allowed = (host: string, hosts: string[]) => {
  const h = host.toLowerCase().replace(/^www\./, "");
  return hosts.some((a) => h === a || h.endsWith(`.${a}`));
};

const sameSource = (
  s: { channel: string; referrerHost: string | null; utmSource: string | null; utmCampaign: string | null },
  c: Classified,
) =>
  s.channel === c.channel &&
  s.referrerHost === c.referrerHost &&
  s.utmSource === c.utmSource &&
  s.utmCampaign === c.utmCampaign;

/**
 * REV-01/03: records one event from the tracking script. The site key only works for pages on the
 * site's allowed hosts (and from a matching Origin). An identify call stores only the hashed email
 * and queues a recomputation when that person is a known CRM lead.
 */
export async function recordTrackingEvent(
  raw: unknown,
  meta: { origin: string | null; queue?: JobQueue; now?: Date },
): Promise<{ kind: "pageview" | "identify" | "conversion"; sessionId?: string }> {
  const input = parseInput(collectSchema, raw);
  const now = meta.now ?? new Date();
  const site = await withTrackingKey(input.k, (tx) =>
    tx.trackingSite.findFirst({
      where: { publicKey: input.k },
      select: { id: true, organizationId: true, brandId: true, allowedHosts: true, identitySalt: true },
    }),
  );
  if (!site) throw notFound("Tracking site");
  const pageHost = new URL(input.u).hostname;
  const originHost = meta.origin ? URL.parse(meta.origin)?.hostname : undefined;
  if (
    !allowed(pageHost, site.allowedHosts) ||
    (meta.origin && (!originHost || !allowed(originHost, site.allowedHosts)))
  ) {
    throw forbidden("This page is not on the site's allowed hosts");
  }

  const result = await withTenant(site.organizationId, async (tx) => {
    const visitor = await tx.trackedVisitor.upsert({
      where: { siteId_anonymousId: { siteId: site.id, anonymousId: input.a } },
      create: {
        organizationId: site.organizationId,
        siteId: site.id,
        anonymousId: input.a,
        firstSeenAt: now,
        lastSeenAt: now,
      },
      update: { lastSeenAt: now },
      select: { id: true, identityHash: true },
    });
    // Serializes events of one browser, so two pageviews cannot open two sessions.
    await tx.$queryRaw`SELECT id FROM tracked_visitors WHERE id = ${visitor.id}::uuid FOR UPDATE`;

    if (input.t === "identify") {
      const hash = input.e ? identityHash(site.identitySalt, input.e) : null;
      if (!hash || hash === visitor.identityHash) return { kind: input.t, known: false };
      await tx.trackedVisitor.update({ where: { id: visitor.id }, data: { identityHash: hash, identifiedAt: now } });
      const known = await tx.revenueContact.count({ where: { brandId: site.brandId, identityHash: hash } });
      return { kind: input.t, known: known > 0 };
    }

    const visit = classifyVisit({ pageUrl: input.u, referrer: input.r ?? null, siteHosts: site.allowedHosts });
    const last = await tx.trackedSession.findFirst({
      where: { visitorId: visitor.id },
      orderBy: { lastEventAt: "desc" },
    });
    const expired = !last || now.getTime() - last.lastEventAt.getTime() > SESSION_GAP_MS;
    const newSource = input.t === "pageview" && last !== null && namesSource(visit) && !sameSource(last, visit);
    const counts = { pageviews: input.t === "pageview" ? 1 : 0, conversions: input.t === "conversion" ? 1 : 0 };
    if (expired || newSource) {
      const session = await tx.trackedSession.create({
        data: {
          organizationId: site.organizationId,
          siteId: site.id,
          visitorId: visitor.id,
          startedAt: now,
          lastEventAt: now,
          ...visit,
          rulesVersion: CHANNEL_RULES_VERSION,
          ...counts,
        },
        select: { id: true },
      });
      return { kind: input.t, known: false, sessionId: session.id };
    }
    await tx.trackedSession.update({
      where: { id: last.id },
      data: {
        lastEventAt: now,
        pageviews: { increment: counts.pageviews },
        conversions: { increment: counts.conversions },
      },
    });
    return { kind: input.t, known: false, sessionId: last.id };
  });

  if (result.known && meta.queue) {
    const bucket = Math.floor(now.getTime() / (10 * 60_000));
    await enqueueJob(
      meta.queue,
      attributeJob,
      { brandId: site.brandId },
      {
        organizationId: site.organizationId,
        idempotencyKey: `${site.brandId}:identify:${bucket}`,
      },
    );
  }
  return { kind: result.kind, sessionId: result.sessionId };
}
