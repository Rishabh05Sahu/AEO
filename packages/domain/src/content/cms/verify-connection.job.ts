import { decryptSecret } from "@acknowleg/core/secrets";
import { withTenant } from "@acknowleg/db";
import { NonRetryableJobError, registerJob } from "@acknowleg/jobs";
import { verifyConnectionJob } from "../content.schema";
import { secretContext } from "./connection.service";
import { cmsHttp } from "./default-http";
import { shopInfo } from "./shopify/shop-queries";
import { shopifyClientFor } from "./shopify/token-store";
import { WordPressClient } from "./wordpress";

/** Signs in to the site (WordPress application password, or Shopify token) and records the outcome. */
export const verifyConnectionRegistration = registerJob(verifyConnectionJob, async (ctx) => {
  const { organizationId, input } = ctx;
  const connection = await withTenant(organizationId, (tx) =>
    tx.cmsConnection.findFirst({ where: { id: input.connectionId, organizationId } }),
  );
  if (!connection) throw new NonRetryableJobError("Connection no longer exists");
  if (!connection.secret) return { status: "disconnected" };

  let outcome: { status: "ok" | "failed"; message: string };
  try {
    if (connection.kind === "shopify") {
      const info = await shopInfo(await shopifyClientFor(organizationId, connection));
      outcome = { status: "ok", message: `Connected to ${info.shop.name}` };
    } else {
      const secret = decryptSecret(connection.secret, secretContext(organizationId));
      const client = new WordPressClient(
        { siteUrl: connection.siteUrl, username: connection.username, password: secret },
        cmsHttp(),
      );
      const user = await client.verify();
      outcome = { status: "ok", message: `Signed in as ${user.name}` };
    }
  } catch (error) {
    outcome = { status: "failed", message: (error as Error).message.slice(0, 500) };
  }
  await withTenant(organizationId, (tx) =>
    tx.cmsConnection.update({
      where: { id: connection.id },
      data: {
        status: outcome.status,
        statusMessage: outcome.message,
        verifiedAt: outcome.status === "ok" ? new Date() : connection.verifiedAt,
      },
    }),
  );
  return outcome;
});
