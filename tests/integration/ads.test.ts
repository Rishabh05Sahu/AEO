import { getOwnerDb, resetDatabase, seedMembership, seedUser } from "@acknowleg/db/testing";
import {
  createAdAccount,
  decideBudgetChange,
  getAds,
  importAdReport,
  requestBudgetChange,
  setAdsWriterOverride,
  type AdsWriter,
} from "@acknowleg/domain/ads";
import { createBrand } from "@acknowleg/domain/brands";
import { JOB_REGISTRATIONS } from "@acknowleg/domain/jobs";
import { executeDelivery } from "@acknowleg/jobs";
import { resolveTenantById, type TenantContext } from "@acknowleg/tenancy";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createTenant, type TenantFixture } from "../setup/fixtures";
import { recordingQueue } from "../setup/recording-queue";

let org: TenantFixture;
let member: TenantContext;
let admin: TenantContext;
let brandId: string;

/** A Google Ads campaign export: 28 days for three campaigns, plus the title lines and total row Google adds. */
function googleAdsExport(scale = 1) {
  const lines = [
    "Campaign report",
    '"Nov 3, 2026 - Nov 30, 2026"',
    "Campaign,Day,Impr.,Clicks,Cost,Conversions,Conv. value",
  ];
  for (let d = 3; d <= 30; d++) {
    const day = `2026-11-${String(d).padStart(2, "0")}`;
    lines.push(`Brand search,${day},1000,80,"$${(40 * scale).toFixed(2)}",4,400.00`);
    lines.push(`Competitor terms,${day},800,30,$60.00,0,0`);
    lines.push(`Display,${day},"10,000",5,$10.00,1,50.00`);
  }
  lines.push('Total: Account,,"328,000","3,220","$3,080.00",140,"12,600.00"');
  return lines.join("\n");
}

async function deliver(queue: ReturnType<typeof recordingQueue>) {
  for (const envelope of queue.sent) {
    const registration = JOB_REGISTRATIONS.find((r) => r.definition.name === "ads.execute-change")!;
    await executeDelivery(registration, envelope, { retryCount: 0, retryLimit: 0 }).catch(() => undefined);
  }
}

beforeEach(async () => {
  await resetDatabase();
  org = await createTenant("Ads Org");
  const m = await seedUser("Marketer");
  await seedMembership(org.organizationId, m.id, "member");
  member = await resolveTenantById(m.id, org.organizationId);
  const a = await seedUser("Head of Growth");
  await seedMembership(org.organizationId, a.id, "admin");
  admin = await resolveTenantById(a.id, org.organizationId);
  brandId = (await createBrand(org.ctx, { name: "Acme", domain: "acme.com" })).id;
});

afterEach(() => setAdsWriterOverride(undefined));

describe("ads (Phase 11)", () => {
  it("imports a real-format report, derives metrics, recommends by rule and alerts", async () => {
    const account = await createAdAccount(member, brandId, {
      platform: "google_ads",
      name: "Acme US",
      currency: "usd",
    });
    const imported = await importAdReport(member, brandId, account.id, {
      filename: "campaigns.csv",
      text: googleAdsExport(),
    });
    expect(imported).toMatchObject({ rows: 84, campaigns: 3, problems: [] });

    const ads = await getAds(member, brandId, account.id);
    expect(ads.window).toMatchObject({ days: 14 });
    expect(ads.window!.to.toISOString().slice(0, 10)).toBe("2026-11-30");
    const brand = ads.metrics!.campaigns.find((c) => c.campaign === "Brand search")!;
    expect(brand).toMatchObject({
      impressions: 14000,
      clicks: 1120,
      cost: 560,
      conversions: 56,
      conversionValue: 5600,
      ctr: 0.08,
      cpc: 0.5,
      cpm: 40,
      cpa: 10,
      roas: 10,
    });
    expect(ads.recommendations.map((r) => r.key)).toEqual([
      "fix:Competitor terms",
      "scale:Brand search",
      "scale:Display",
      "ctr:Display",
    ]);
    expect(await getOwnerDb().notification.count({ where: { kind: "ads.alert" } })).toBeGreaterThan(0);

    // A newer export restating the same days replaces them instead of double counting.
    await importAdReport(member, brandId, account.id, { filename: "campaigns-v2.csv", text: googleAdsExport(2) });
    expect(await getOwnerDb().adCampaignDay.count()).toBe(84);
    expect(
      (await getAds(member, brandId, account.id)).metrics!.campaigns.find((c) => c.campaign === "Brand search")!.cost,
    ).toBe(1120);

    await expect(
      importAdReport(member, brandId, account.id, { filename: "bad.csv", text: "Campaign,Impressions\nx,1" }),
    ).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });
  });

  it("executes an approved budget change exactly once, audits it, and blocks without a connection", async () => {
    const account = await createAdAccount(member, brandId, {
      platform: "google_ads",
      name: "Acme US",
      currency: "USD",
    });
    await importAdReport(member, brandId, account.id, { filename: "c.csv", text: googleAdsExport() });
    const input = {
      campaign: "Brand search",
      currentDailyBudget: "50",
      proposedDailyBudget: "60",
      reason: "Scale the winner: CPA 30% below average",
    };
    await expect(
      requestBudgetChange(member, brandId, account.id, { ...input, proposedDailyBudget: "500" }),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
    await expect(
      requestBudgetChange(member, brandId, account.id, { ...input, campaign: "Unknown" }),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED" });

    // No API connection: the approved change ends blocked with what is needed.
    const first = await requestBudgetChange(member, brandId, account.id, input);
    await expect(
      decideBudgetChange(member, recordingQueue(), brandId, first.id, { decision: "approved" }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    let queue = recordingQueue();
    await decideBudgetChange(admin, queue, brandId, first.id, { decision: "approved" });
    await deliver(queue);
    const blocked = await getOwnerDb().adChangeRequest.findUniqueOrThrow({ where: { id: first.id } });
    expect(blocked.status).toBe("blocked");
    expect(blocked.result).toContain("developer token");

    // With a connection: applied once, even if the job is delivered twice.
    const applied: { campaign: string; budgetMicros: bigint; idempotencyKey: string }[] = [];
    const writer: AdsWriter = {
      platform: "google_ads",
      setDailyBudget: (change) => {
        applied.push(change);
        return Promise.resolve({ reference: "customers/1/campaignBudgets/9" });
      },
    };
    setAdsWriterOverride([writer]);
    const second = await requestBudgetChange(member, brandId, account.id, input);
    queue = recordingQueue();
    await decideBudgetChange(admin, queue, brandId, second.id, { decision: "approved" });
    queue.sent.push(queue.sent[0]!);
    await deliver(queue);
    expect(applied).toEqual([
      {
        organizationId: org.organizationId,
        accountId: account.id,
        accountName: "Acme US",
        campaign: "Brand search",
        budgetMicros: 60_000_000n,
        idempotencyKey: second.id,
      },
    ]);
    expect(await getOwnerDb().adChangeRequest.findUniqueOrThrow({ where: { id: second.id } })).toMatchObject({
      status: "executed",
    });
    const audit = await getOwnerDb().auditLog.findMany({
      where: { targetId: second.id },
      orderBy: { createdAt: "asc" },
      select: { action: true },
    });
    expect(audit.map((a) => a.action)).toEqual(["ads.change_requested", "ads.change_approved", "ads.change_executed"]);
    await expect(
      decideBudgetChange(admin, recordingQueue(), brandId, second.id, { decision: "approved" }),
    ).rejects.toMatchObject({ code: "CONFLICT" });
  });

  it("enforces permissions and tenancy", async () => {
    const account = await createAdAccount(member, brandId, { platform: "meta", name: "Acme Meta", currency: "EUR" });
    const viewerUser = await seedUser("Viewer");
    await seedMembership(org.organizationId, viewerUser.id, "viewer");
    const viewer = await resolveTenantById(viewerUser.id, org.organizationId);
    await expect(
      importAdReport(viewer, brandId, account.id, { filename: "x.csv", text: googleAdsExport() }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect((await getAds(viewer, brandId)).accounts).toHaveLength(1);
    const other = await createTenant("Other Org");
    await expect(getAds(other.ctx, brandId)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(
      importAdReport(other.ctx, brandId, account.id, { filename: "x.csv", text: googleAdsExport() }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});
