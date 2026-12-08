import { isUuid, notFound, validationFailed } from "@acknowleg/core";
import { withTenant, type Tx } from "@acknowleg/db";
import { assertPermission, type TenantContext } from "@acknowleg/tenancy";
import { recordAudit } from "../audit";
import { requireBrand } from "../brands/brand.service";
import { notifyMembers } from "../notifications";
import { parseInput } from "../shared/parse-input";
import { accountInputSchema, MAX_IMPORT_ROWS } from "./ads.schema";
import { accountRecommendations } from "./ads-query.service";
import { parseAdReport } from "./report-parser";

export async function requireAdAccount(tx: Tx, ctx: TenantContext, brandId: string, accountId: string) {
  await requireBrand(tx, ctx, brandId);
  const account = isUuid(accountId) ? await tx.adAccount.findFirst({ where: { id: accountId, brandId } }) : null;
  if (!account) throw notFound("Ad account");
  return account;
}

export async function createAdAccount(ctx: TenantContext, brandId: string, input: unknown) {
  assertPermission(ctx, "ads:write");
  const data = parseInput(accountInputSchema, input);
  return withTenant(ctx.organizationId, async (tx) => {
    await requireBrand(tx, ctx, brandId);
    const account = await tx.adAccount.create({
      data: { ...data, organizationId: ctx.organizationId, brandId, createdById: ctx.userId },
    });
    await recordAudit(tx, ctx, {
      action: "ads.account_created",
      targetType: "ad_account",
      targetId: account.id,
      metadata: { platform: data.platform },
    });
    return account;
  });
}

/**
 * ADV-05: imports a campaign report broken down by day. Days already imported for the same
 * campaign are replaced (a newer export may restate them). High-priority recommendations that
 * the import produces alert members once (ADV-21).
 */
export async function importAdReport(
  ctx: TenantContext,
  brandId: string,
  accountId: string,
  input: { filename: string; text: string },
) {
  assertPermission(ctx, "ads:write");
  const { rows, problems } = parseAdReport(input.text);
  if (rows.length === 0) throw validationFailed(problems[0] ?? "The report has no rows", { problems });
  if (rows.length > MAX_IMPORT_ROWS) throw validationFailed(`At most ${MAX_IMPORT_ROWS} rows per import`);
  const days = rows.map((r) => r.day).sort();
  const result = await withTenant(ctx.organizationId, async (tx) => {
    const account = await requireAdAccount(tx, ctx, brandId, accountId);
    const record = await tx.adImport.create({
      data: {
        organizationId: ctx.organizationId,
        accountId: account.id,
        filename: input.filename.slice(0, 200) || "report.csv",
        rows: rows.length,
        periodStart: new Date(`${days[0]}T00:00:00Z`),
        periodEnd: new Date(`${days.at(-1)}T00:00:00Z`),
        createdById: ctx.userId,
      },
    });
    for (const campaign of new Set(rows.map((r) => r.campaign))) {
      const replaced = rows.filter((r) => r.campaign === campaign).map((r) => new Date(`${r.day}T00:00:00Z`));
      await tx.adCampaignDay.deleteMany({ where: { accountId: account.id, campaign, day: { in: replaced } } });
    }
    // Two lines for the same campaign and day in one file are summed (e.g. per-device exports).
    const merged = new Map<string, (typeof rows)[number]>();
    for (const r of rows) {
      const key = `${r.campaign}|${r.day}`;
      const prev = merged.get(key);
      merged.set(
        key,
        prev
          ? {
              ...r,
              impressions: prev.impressions + r.impressions,
              clicks: prev.clicks + r.clicks,
              costMicros: prev.costMicros + r.costMicros,
              conversions: String(Number(prev.conversions) + Number(r.conversions)),
              conversionValue:
                prev.conversionValue === null || r.conversionValue === null
                  ? null
                  : String(Number(prev.conversionValue) + Number(r.conversionValue)),
            }
          : r,
      );
    }
    await tx.adCampaignDay.createMany({
      data: [...merged.values()].map((r) => ({
        organizationId: ctx.organizationId,
        accountId: account.id,
        importId: record.id,
        campaign: r.campaign,
        day: new Date(`${r.day}T00:00:00Z`),
        impressions: r.impressions,
        clicks: r.clicks,
        costMicros: r.costMicros,
        conversions: r.conversions,
        conversionValue: r.conversionValue,
      })),
    });
    await recordAudit(tx, ctx, {
      action: "ads.report_imported",
      targetType: "ad_account",
      targetId: account.id,
      metadata: { rows: rows.length },
    });
    const urgent = (await accountRecommendations(tx, account.id)).filter((r) => r.priority === "high");
    if (urgent.length) {
      await notifyMembers(
        tx,
        ctx.organizationId,
        {
          kind: "ads.alert",
          title: `${urgent.length} high-priority ad recommendation${urgent.length === 1 ? "" : "s"} for ${account.name}`,
          body: urgent
            .map((r) => r.title)
            .join("; ")
            .slice(0, 280),
          link: `brands/${brandId}/ads?account=${account.id}`,
          sourceId: record.id,
        },
        { brandId },
      );
    }
    return { importId: record.id, rows: rows.length, campaigns: new Set(rows.map((r) => r.campaign)).size };
  });
  return { ...result, problems };
}
