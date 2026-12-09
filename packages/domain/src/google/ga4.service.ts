import { isUuid, notFound } from "@statwide/core";
import { withTenant } from "@statwide/db";
import { assertPermission, type TenantContext } from "@statwide/tenancy";
import { requireBrand } from "../brands/brand.service";
import type { Ga4Property } from "./analytics";
import { googleAvailable } from "./connection.service";

export interface AssistantComparison {
  assistant: string;
  ga4Sessions: number;
  ga4KeyEvents: number;
  /** Visits our tracking script recorded from the same assistant over the same days. */
  trackedVisits: number;
}

/**
 * A13: GA4 sessions and key events from AI assistants next to our own tracked visits for the same
 * days. Two independent measurements, shown side by side, never merged.
 */
export async function getGa4Comparison(ctx: TenantContext, brandId: string) {
  assertPermission(ctx, "revenue:read");
  if (!isUuid(brandId)) throw notFound("Brand");
  return withTenant(ctx.organizationId, async (tx) => {
    await requireBrand(tx, ctx, brandId);
    const connection = await tx.googleConnection.findUnique({
      where: { brandId },
      select: {
        secret: true,
        scopes: true,
        ga4Property: true,
        ga4Properties: true,
        ga4SyncedAt: true,
        status: true,
        statusMessage: true,
      },
    });
    const rows = await tx.ga4Traffic.findMany({
      where: { brandId },
      select: { date: true, channel: true, aiEngine: true, sessions: true, keyEvents: true },
    });
    const dates = rows.map((r) => r.date.getTime());
    const range = dates.length ? { from: new Date(Math.min(...dates)), to: new Date(Math.max(...dates)) } : null;
    const site = await tx.trackingSite.findFirst({ where: { brandId }, select: { id: true } });
    const tracked =
      site && range
        ? await tx.trackedSession.groupBy({
            by: ["aiEngine"],
            where: {
              siteId: site.id,
              channel: "ai",
              startedAt: { gte: range.from, lt: new Date(range.to.getTime() + 86_400_000) },
            },
            _count: { _all: true },
          })
        : [];
    const byAssistant = new Map<string, AssistantComparison>();
    const row = (name: string) => {
      let r = byAssistant.get(name);
      if (!r) byAssistant.set(name, (r = { assistant: name, ga4Sessions: 0, ga4KeyEvents: 0, trackedVisits: 0 }));
      return r;
    };
    let totalSessions = 0;
    let totalKeyEvents = 0;
    for (const r of rows) {
      totalSessions += r.sessions;
      totalKeyEvents += r.keyEvents;
      if (r.channel !== "ai") continue;
      const a = row(r.aiEngine ?? "Other AI");
      a.ga4Sessions += r.sessions;
      a.ga4KeyEvents += r.keyEvents;
    }
    for (const t of tracked) row(t.aiEngine ?? "Other AI").trackedVisits += t._count._all;
    const assistants = [...byAssistant.values()].sort((a, b) => b.ga4Sessions - a.ga4Sessions);
    const aiSessions = assistants.reduce((s, a) => s + a.ga4Sessions, 0);
    return {
      available: googleAvailable(),
      connection: connection
        ? {
            connected: connection.secret !== null,
            analyticsGranted: connection.scopes.includes("https://www.googleapis.com/auth/analytics.readonly"),
            ga4Property: connection.ga4Property,
            ga4Properties: connection.ga4Properties as unknown as Ga4Property[],
            ga4SyncedAt: connection.ga4SyncedAt,
            status: connection.status,
            statusMessage: connection.statusMessage,
          }
        : null,
      range,
      tracking: Boolean(site),
      totals: {
        sessions: totalSessions,
        keyEvents: totalKeyEvents,
        aiSessions,
        aiShare: totalSessions ? aiSessions / totalSessions : null,
      },
      assistants,
    };
  });
}
