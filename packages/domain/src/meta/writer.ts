import { withTenant } from "@acknowleg/db";
import { z } from "zod";
import type { AdsWriter } from "../ads/ads-writer";
import { cmsHttp } from "../content/cms/default-http";
import { MetaError } from "./graph";
import { microsToMinorUnits } from "./mapping";
import { metaGraphFor } from "./token-store";

const campaignSchema = z.object({ id: z.string(), name: z.string(), daily_budget: z.string().optional() });

/**
 * META-03: applies an approved daily budget to a Meta campaign found by its exact name on the
 * linked ad account. Setting an absolute budget is idempotent, so a retry cannot apply it twice.
 * Campaigns whose budget lives on ad sets (no campaign budget) are refused with the reason.
 */
export const metaAdsWriter: AdsWriter = {
  platform: "meta",
  async setDailyBudget(input) {
    const account = await withTenant(input.organizationId, (tx) =>
      tx.adAccount.findFirst({ where: { id: input.accountId, platform: "meta" } }),
    );
    if (!account?.externalId || !account.connectionId)
      throw new MetaError("This ad account is not linked to Meta; link it on the Ads tab", false);
    const graph = await metaGraphFor(input.organizationId, account.connectionId, cmsHttp());
    const filtering = JSON.stringify([{ field: "name", operator: "EQUAL", value: input.campaign }]);
    const matches = await graph.all(
      `/${account.externalId}/campaigns?fields=id,name,daily_budget&limit=50&filtering=${encodeURIComponent(filtering)}`,
      campaignSchema,
      2,
    );
    const exact = matches.filter((c) => c.name === input.campaign);
    if (exact.length !== 1)
      throw new MetaError(
        exact.length
          ? `${exact.length} campaigns are named "${input.campaign}"`
          : `No campaign named "${input.campaign}"`,
        false,
      );
    const campaign = exact[0]!;
    if (!campaign.daily_budget)
      throw new MetaError("This campaign's budget is set on its ad sets; change it in Ads Manager", false);
    const amount = microsToMinorUnits(input.budgetMicros, account.currency);
    if (amount <= 0n) throw new MetaError("The budget is below the currency's smallest unit", false);
    await graph.post(`/${campaign.id}`, { daily_budget: amount.toString() }, z.object({ success: z.boolean() }));
    return { reference: `campaign ${campaign.id}, daily_budget ${amount.toString()}` };
  },
};
