import { createHash, randomInt } from "node:crypto";
import { withTenant } from "@acknowleg/db";
import { NonRetryableJobError, registerJob } from "@acknowleg/jobs";
import { z } from "zod";
import { cmsHttp } from "../content/cms/default-http";
import { MetaError } from "./graph";
import { metaAudienceJob } from "./meta.schema";
import { metaGraphFor } from "./token-store";

const BATCH = 10_000;
const MAX_MEMBERS = 500_000;

/**
 * META-06: a customer-list custom audience of the brand's AI-sourced leads (direct or assisted,
 * not spam). Each sync replaces the whole list (usersreplace session), so deleted leads drop out.
 * Only SHA-256 hashes of normalized emails are sent.
 */
export const metaAudienceRegistration = registerJob(metaAudienceJob, async ({ organizationId, input }) => {
  const loaded = await withTenant(organizationId, async (tx) => {
    const connection = await tx.adPlatformConnection.findFirst({
      where: { id: input.connectionId, platform: "meta" },
      include: { brand: { select: { name: true } } },
    });
    if (!connection) return null;
    const account = await tx.adAccount.findFirst({
      where: { brandId: connection.brandId, platform: "meta", source: "api" },
      orderBy: { createdAt: "asc" },
    });
    const leads = await tx.lead.findMany({
      where: { brandId: connection.brandId, aiTouch: { in: ["direct", "assisted"] }, status: { not: "spam" } },
      select: { email: true },
      distinct: ["email"],
      take: MAX_MEMBERS,
    });
    return { connection, account, emails: leads.map((l) => l.email) };
  });
  if (!loaded?.account?.externalId) return { status: "no linked ad account" };
  const { connection, account, emails } = loaded;
  try {
    const graph = await metaGraphFor(organizationId, connection.id, cmsHttp());
    let audienceId = connection.audienceId;
    if (!audienceId) {
      const created = await graph.post(
        `/${account.externalId}/customaudiences`,
        {
          name: `Acknowleg: AI-sourced leads (${connection.brand.name})`.slice(0, 200),
          subtype: "CUSTOM",
          description: "Website leads whose visit came from, or was preceded by, an AI assistant. Synced by Acknowleg.",
          customer_file_source: "USER_PROVIDED_ONLY",
        },
        z.object({ id: z.string() }),
      );
      audienceId = created.id;
      await withTenant(organizationId, (tx) =>
        tx.adPlatformConnection.update({ where: { id: connection.id }, data: { audienceId } }),
      );
    }
    const hashes = emails.map((e) => [createHash("sha256").update(e.trim().toLowerCase()).digest("hex")]);
    if (hashes.length > 0) {
      const sessionId = randomInt(1, 2 ** 47);
      const batches = Math.ceil(hashes.length / BATCH);
      for (let i = 0; i < batches; i++) {
        await graph.post(
          `/${audienceId}/usersreplace`,
          {
            payload: { schema: "EMAIL_SHA256", data: hashes.slice(i * BATCH, (i + 1) * BATCH) },
            session: {
              session_id: sessionId,
              batch_seq: i + 1,
              last_batch_flag: i === batches - 1,
              estimated_num_total: hashes.length,
            },
          },
          z.object({ audience_id: z.string().optional() }).passthrough(),
        );
      }
    }
    await withTenant(organizationId, (tx) =>
      tx.adPlatformConnection.update({
        where: { id: connection.id },
        data: { audienceSyncedAt: new Date(), audienceSize: hashes.length },
      }),
    );
    return { status: "synced", members: hashes.length, audienceId };
  } catch (error) {
    if (error instanceof MetaError && !error.retryable) {
      await withTenant(organizationId, (tx) =>
        tx.adPlatformConnection.update({
          where: { id: connection.id },
          data: { statusMessage: `Audience: ${error.message}` },
        }),
      );
      throw new NonRetryableJobError(error.message);
    }
    throw error;
  }
});
