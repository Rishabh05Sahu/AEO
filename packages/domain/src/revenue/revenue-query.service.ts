import { withTenant } from "@statwide/db";
import { assertPermission, type TenantContext } from "@statwide/tenancy";
import { requireBrand } from "../brands/brand.service";
import { ATTRIBUTION_MODEL } from "./attribution";
import { CHANNEL_RULES_VERSION } from "./channel";
import { addMoney, buildFunnel, type Money } from "./funnel";
import { crmAvailable } from "./crm-oauth/connection.service";
import { OAUTH_CRMS } from "./crm-oauth/providers";
import { hubspotAvailable } from "./hubspot/connection.service";
import { CONTACTS_WRITE_SCOPE } from "./hubspot/oauth";
import { MAX_ATTRIBUTED_CONTACTS, PERIODS } from "./revenue.schema";

const DAY = 86_400_000;

/** The Revenue tab: tracking health, AI traffic, the attributed funnel, contribution and journeys. */
export async function getRevenue(ctx: TenantContext, brandId: string, options: { days?: number } = {}) {
  assertPermission(ctx, "revenue:read");
  const days = PERIODS.find((p) => p === options.days) ?? 90;
  const since = new Date(Date.now() - days * DAY);
  return withTenant(ctx.organizationId, async (tx) => {
    await requireBrand(tx, ctx, brandId);
    const site = await tx.trackingSite.findFirst({
      where: { brandId },
      select: { id: true, publicKey: true, allowedHosts: true, lookbackDays: true, createdAt: true },
    });
    const imports = await tx.crmImport.findMany({ where: { brandId }, orderBy: { createdAt: "desc" }, take: 5 });
    const hubspot = await tx.crmConnection.findFirst({
      where: { brandId, provider: "hubspot" },
      select: {
        status: true,
        statusMessage: true,
        lastSyncedAt: true,
        externalAccountId: true,
        secret: true,
        scopes: true,
        pushLeads: true,
      },
    });
    const crm = {
      hubspotAvailable: hubspotAvailable(),
      hubspot: hubspot
        ? {
            connected: hubspot.secret !== null,
            status: hubspot.status,
            statusMessage: hubspot.statusMessage,
            lastSyncedAt: hubspot.lastSyncedAt,
            accountId: hubspot.externalAccountId,
            canWriteContacts: hubspot.scopes.includes(CONTACTS_WRITE_SCOPE),
            pushLeads: hubspot.pushLeads,
          }
        : null,
      // C3.2: Salesforce and Zoho CRM, when the server has their app credentials or a connection exists.
      oauth: await Promise.all(
        OAUTH_CRMS.map(async (provider) => {
          const c = await tx.crmConnection.findFirst({
            where: { brandId, provider },
            select: { status: true, statusMessage: true, lastSyncedAt: true, externalAccountId: true, secret: true },
          });
          return {
            provider,
            available: crmAvailable(provider),
            connection: c
              ? {
                  connected: c.secret !== null,
                  status: c.status,
                  statusMessage: c.statusMessage,
                  lastSyncedAt: c.lastSyncedAt,
                  accountId: c.externalAccountId,
                }
              : null,
          };
        }),
      ),
    };
    const meta = { days, model: ATTRIBUTION_MODEL, rulesVersion: CHANNEL_RULES_VERSION, imports, crm };
    if (!site) return { ...meta, site: null, tracking: null, funnel: null, contribution: null, deals: [] };

    const inPeriod = { siteId: site.id, startedAt: { gte: since } };
    const [last, channels, engines, landings, aiVisitors] = await Promise.all([
      tx.trackedSession.findFirst({
        where: { siteId: site.id },
        orderBy: { lastEventAt: "desc" },
        select: { lastEventAt: true },
      }),
      tx.trackedSession.groupBy({ by: ["channel"], where: inPeriod, _count: { _all: true } }),
      tx.trackedSession.groupBy({ by: ["aiEngine"], where: { ...inPeriod, channel: "ai" }, _count: { _all: true } }),
      tx.trackedSession.groupBy({
        by: ["landingPath"],
        where: { ...inPeriod, channel: "ai" },
        _count: { _all: true },
        _sum: { conversions: true },
        orderBy: { _count: { landingPath: "desc" } },
        take: 10,
      }),
      tx.trackedSession.findMany({
        where: { ...inPeriod, channel: "ai" },
        distinct: ["visitorId"],
        select: { visitorId: true },
      }),
    ]);
    const tracking = {
      lastEventAt: last?.lastEventAt ?? null,
      sessions: channels.reduce((n, c) => n + c._count._all, 0),
      channels: channels
        .map((c) => ({ channel: c.channel, sessions: c._count._all }))
        .sort((a, b) => b.sessions - a.sessions),
      engines: engines
        .map((e) => ({ engine: e.aiEngine ?? "Unknown", sessions: e._count._all }))
        .sort((a, b) => b.sessions - a.sessions),
      aiVisitors: aiVisitors.length,
      aiLandings: landings.map((l) => ({
        path: l.landingPath,
        sessions: l._count._all,
        conversions: l._sum.conversions ?? 0,
      })),
    };

    const cohort = await tx.revenueContact.findMany({
      where: { brandId, createdAtSource: { gte: since } },
      select: {
        id: true,
        stage: true,
        facts: { select: { class: true, aiEngine: true, landingPath: true } },
        deals: { select: { status: true, amount: true, currency: true } },
      },
      take: MAX_ATTRIBUTED_CONTACTS,
    });
    const leads = cohort.map((c) => ({
      stage: c.stage,
      factClass: c.facts[0]?.class ?? null,
      deals: c.deals.map((d) => ({ status: d.status, amount: d.amount.toFixed(2), currency: d.currency })),
    }));
    const funnel = buildFunnel(leads);

    // Contribution: which landing pages and assistants the attributed leads came through.
    const contribution = new Map<
      string,
      { kind: "page" | "engine"; key: string; direct: number; assisted: number; revenue: Money }
    >();
    cohort.forEach((c, i) => {
      const fact = c.facts[0];
      if (!fact || fact.class === "influenced") return;
      for (const [kind, key] of [
        ["page", fact.landingPath],
        ["engine", fact.aiEngine],
      ] as const) {
        if (!key) continue;
        const row = contribution.get(`${kind}:${key}`) ?? { kind, key, direct: 0, assisted: 0, revenue: {} };
        row[fact.class as "direct" | "assisted"] += 1;
        for (const d of leads[i]!.deals) if (d.status === "won") addMoney(row.revenue, d.currency, d.amount);
        contribution.set(`${kind}:${key}`, row);
      }
    });

    const deals = await tx.revenueDeal.findMany({
      where: { brandId, contact: { facts: { some: {} }, createdAtSource: { gte: since } } },
      orderBy: { createdAtSource: "desc" },
      take: 15,
      select: {
        id: true,
        name: true,
        status: true,
        amount: true,
        currency: true,
        createdAtSource: true,
        closedAt: true,
        contact: {
          select: {
            identityHash: true,
            createdAtSource: true,
            facts: { select: { class: true, evidence: true, lookbackDays: true } },
          },
        },
      },
    });
    const hashes = [...new Set(deals.map((d) => d.contact.identityHash))];
    const sessions = hashes.length
      ? await tx.trackedSession.findMany({
          where: {
            siteId: site.id,
            visitor: { identityHash: { in: hashes } },
            startedAt: { gte: new Date(since.getTime() - site.lookbackDays * DAY) },
          },
          select: {
            startedAt: true,
            channel: true,
            aiEngine: true,
            landingPath: true,
            visitor: { select: { identityHash: true } },
          },
          orderBy: { startedAt: "asc" },
        })
      : [];
    return {
      ...meta,
      site,
      tracking,
      funnel,
      contribution: [...contribution.values()]
        .sort((a, b) => b.direct + b.assisted - (a.direct + a.assisted))
        .slice(0, 20),
      deals: deals.map((d) => ({
        id: d.id,
        name: d.name,
        status: d.status,
        amount: d.amount.toFixed(2),
        currency: d.currency,
        createdAt: d.createdAtSource,
        closedAt: d.closedAt,
        fact: d.contact.facts[0]!,
        journey: sessions
          .filter(
            (s) =>
              s.visitor.identityHash === d.contact.identityHash &&
              s.startedAt.getTime() <= d.contact.createdAtSource.getTime() + 3_600_000,
          )
          .slice(-10)
          .map((s) => ({ at: s.startedAt, channel: s.channel, aiEngine: s.aiEngine, landingPath: s.landingPath })),
        leadAt: d.contact.createdAtSource,
      })),
    };
  });
}
