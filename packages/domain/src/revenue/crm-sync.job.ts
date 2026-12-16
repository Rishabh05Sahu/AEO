import { withScheduler, withTenant } from "@statwide/db";
import { enqueueJob, NonRetryableJobError, registerJob, registerSystemJob, type JobQueue } from "@statwide/jobs";
import { getWorkerQueue } from "../shared/worker-queue";
import { CRM_LABEL, CrmError, type OAuthCrm } from "./crm-oauth/providers";
import { salesforceRecords, zohoRecords, type CrmRecords } from "./crm-oauth/records";
import { crmApiFor } from "./crm-oauth/token-store";
import { upsertContacts, upsertDeals } from "./crm-writer";
import { HubSpotError } from "./hubspot/client";
import { hubspotRecords } from "./hubspot/records";
import { hubspotClientFor } from "./hubspot/token-store";
import { attributeJob, crmSyncJob } from "./revenue.schema";

async function recordsFor(
  provider: string,
  organizationId: string,
  connectionId: string,
  salt: string,
): Promise<CrmRecords> {
  try {
    if (provider === "hubspot") return await hubspotRecords(await hubspotClientFor(organizationId, connectionId), salt);
    if (provider === "salesforce" || provider === "zoho") {
      const api = await crmApiFor(provider, organizationId, connectionId);
      return provider === "salesforce" ? await salesforceRecords(api, salt) : await zohoRecords(api, salt);
    }
  } catch (error) {
    if ((error instanceof HubSpotError || error instanceof CrmError) && !error.retryable)
      throw new NonRetryableJobError(error.message);
    throw error;
  }
  throw new NonRetryableJobError(`Unknown CRM ${provider}`);
}

/**
 * REV-05/06 and C3.2: one live sync of a CRM connection (HubSpot, Salesforce or Zoho CRM): its
 * contacts and deals are written like a CSV import, then attribution is recomputed.
 */
export const crmSyncRegistration = registerJob(crmSyncJob, async ({ organizationId, input }) => {
  const connection = await withTenant(organizationId, (tx) =>
    tx.crmConnection.findFirst({
      where: { id: input.connectionId },
      include: { brand: { select: { trackingSite: { select: { identitySalt: true } } } } },
    }),
  );
  const label = CRM_LABEL[(connection?.provider ?? "hubspot") as OAuthCrm | "hubspot"] ?? connection?.provider;
  if (!connection?.secret) throw new NonRetryableJobError(`${label} connection missing or disconnected`);
  const salt = connection.brand.trackingSite?.identitySalt;
  if (!salt) throw new NonRetryableJobError("Tracking is not set up for this brand");
  const { contacts, deals, unlinked } = await recordsFor(connection.provider, organizationId, connection.id, salt);

  const filename = `${label} sync (account ${connection.externalAccountId})`;
  await withTenant(organizationId, async (tx) => {
    const scope = { organizationId, brandId: connection.brandId };
    const contactImport = await tx.crmImport.create({
      data: { ...scope, kind: "contacts", filename, rows: contacts.length },
    });
    await upsertContacts(tx, { ...scope, importId: contactImport.id }, contacts);
    const dealImport = await tx.crmImport.create({ data: { ...scope, kind: "deals", filename, rows: deals.length } });
    await upsertDeals(tx, { ...scope, importId: dealImport.id }, deals);
    await tx.crmConnection.update({
      where: { id: connection.id },
      data: {
        status: "ok",
        lastSyncedAt: new Date(),
        statusMessage: `Synced ${contacts.length} contacts and ${deals.length} deals${unlinked ? `; ${unlinked} deals without a contact email skipped` : ""}`,
      },
    });
  });
  await enqueueJob(
    getWorkerQueue(),
    attributeJob,
    { brandId: connection.brandId },
    { organizationId, idempotencyKey: `${connection.brandId}:crm-sync:${Date.now()}` },
  );
  return { contacts: contacts.length, deals: deals.length, unlinked };
});

/** Daily 04:00 UTC: one sync per connected CRM (deduplicated per connection and day). */
export function crmSyncDispatcher(queue: JobQueue) {
  return registerSystemJob(
    { name: "revenue.dispatch-crm-sync", cron: "0 4 * * *", timeoutSeconds: 300 },
    async (log) => {
      const connections = await withScheduler((tx) =>
        tx.crmConnection.findMany({
          where: { secret: { not: null } },
          select: { id: true, organizationId: true },
          take: 10_000,
        }),
      );
      const day = new Date().toISOString().slice(0, 10);
      for (const c of connections)
        await enqueueJob(
          queue,
          crmSyncJob,
          { connectionId: c.id },
          { organizationId: c.organizationId, idempotencyKey: `${c.id}:daily:${day}` },
        );
      if (connections.length) log.info({ connections: connections.length }, "crm syncs queued");
    },
  );
}
