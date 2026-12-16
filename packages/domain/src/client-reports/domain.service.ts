import { promises as dns } from "node:dns";
import { conflict, notFound, validationFailed } from "@statwide/core";
import { isUniqueViolation, withReportDomain, withTenant } from "@statwide/db";
import { assertPermission, type TenantContext } from "@statwide/tenancy";
import { z } from "zod";
import { recordAudit } from "../audit";
import { parseInput } from "../shared/parse-input";

const HOST = /^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;
/** The app's own hostname (APP_URL); report domains are every other hostname pointing at it. */
export const appHost = () => URL.parse(process.env.APP_URL ?? "")?.hostname.toLowerCase() ?? "";

export interface DnsResolver {
  cname(host: string): Promise<string[]>;
  a(host: string): Promise<string[]>;
}
const systemDns: DnsResolver = { cname: (h) => dns.resolveCname(h), a: (h) => dns.resolve4(h) };

const domainSchema = z.object({
  domain: z.string().transform((value, ctx) => {
    const host = value
      .trim()
      .toLowerCase()
      .replace(/^https?:\/\//, "")
      .split(/[/:?#]/)[0]!
      .replace(/\.$/, "");
    if (!HOST.test(host) || host.split(".").length < 3) {
      ctx.addIssue({ code: "custom", message: "Use a subdomain you control, e.g. reports.youragency.com" });
      return z.NEVER;
    }
    const app = appHost();
    if (app && (host === app || host.endsWith(`.${app}`))) {
      ctx.addIssue({ code: "custom", message: "Use a domain of your own, not the app's" });
      return z.NEVER;
    }
    return host;
  }),
});

/**
 * A17: the agency's own hostname for client report links. Admins add it, point a CNAME at the
 * app, then verify; until verified it serves nothing and no certificate is issued for it.
 */
export async function setReportDomain(ctx: TenantContext, raw: unknown) {
  assertPermission(ctx, "report:share");
  const { domain } = parseInput(domainSchema, raw);
  try {
    return await withTenant(ctx.organizationId, async (tx) => {
      const saved = await tx.reportDomain.upsert({
        where: { organizationId: ctx.organizationId },
        create: { organizationId: ctx.organizationId, domain, createdById: ctx.userId },
        update: { domain, verifiedAt: null },
        select: { domain: true, verifiedAt: true },
      });
      await recordAudit(tx, ctx, {
        action: "report.domain_set",
        targetType: "organization",
        targetId: ctx.organizationId,
        metadata: { domain },
      });
      return saved;
    });
  } catch (error) {
    if (isUniqueViolation(error)) throw conflict("This domain is already used by another organization");
    throw error;
  }
}

/** Verified when the hostname is a CNAME of the app host, or resolves to the same IPv4 addresses. */
export async function verifyReportDomain(ctx: TenantContext, resolver: DnsResolver = systemDns) {
  assertPermission(ctx, "report:share");
  const row = await withTenant(ctx.organizationId, (tx) =>
    tx.reportDomain.findFirst({ where: { organizationId: ctx.organizationId } }),
  );
  if (!row) throw notFound("Report domain");
  const app = appHost();
  if (!app) throw validationFailed("APP_URL is not set on this server");
  const cnames = await resolver.cname(row.domain).catch(() => [] as string[]);
  let ok = cnames.some((c) => c.toLowerCase().replace(/\.$/, "") === app);
  if (!ok) {
    const none: string[] = [];
    const [mine, theirs] = await Promise.all([
      resolver.a(app).catch(() => none),
      resolver.a(row.domain).catch(() => none),
    ]);
    ok = theirs.length > 0 && theirs.every((ip) => mine.includes(ip));
  }
  if (!ok)
    throw validationFailed(
      `${row.domain} does not point at ${app} yet: add a CNAME record and try again (DNS can take a while)`,
    );
  return withTenant(ctx.organizationId, async (tx) => {
    const saved = await tx.reportDomain.update({
      where: { id: row.id },
      data: { verifiedAt: new Date() },
      select: { domain: true, verifiedAt: true },
    });
    await recordAudit(tx, ctx, {
      action: "report.domain_verified",
      targetType: "organization",
      targetId: ctx.organizationId,
      metadata: { domain: row.domain },
    });
    return saved;
  });
}

export async function removeReportDomain(ctx: TenantContext) {
  assertPermission(ctx, "report:share");
  await withTenant(ctx.organizationId, async (tx) => {
    await tx.reportDomain.deleteMany({ where: { organizationId: ctx.organizationId } });
    await recordAudit(tx, ctx, {
      action: "report.domain_removed",
      targetType: "organization",
      targetId: ctx.organizationId,
    });
  });
}

export async function getReportDomain(ctx: TenantContext) {
  assertPermission(ctx, "report:share");
  return withTenant(ctx.organizationId, (tx) =>
    tx.reportDomain.findFirst({
      where: { organizationId: ctx.organizationId },
      select: { domain: true, verifiedAt: true },
    }),
  );
}

/** The organization a verified report hostname belongs to (null for unknown or unverified hosts). */
export async function reportDomainOrganization(hostname: string): Promise<string | null> {
  const host = hostname.toLowerCase().replace(/:\d+$/, "");
  if (!HOST.test(host)) return null;
  const row = await withReportDomain(host, (tx) =>
    tx.reportDomain.findFirst({ where: { domain: host }, select: { organizationId: true, verifiedAt: true } }),
  );
  return row?.verifiedAt ? row.organizationId : null;
}
