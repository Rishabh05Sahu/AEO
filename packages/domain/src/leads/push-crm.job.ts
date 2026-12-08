import { createLogger } from "@acknowleg/core";
import { withTenant } from "@acknowleg/db";
import { registerJob } from "@acknowleg/jobs";
import { z } from "zod";
import { cmsHttp } from "../content/cms/default-http";
import { HubSpotError } from "../revenue/hubspot/client";
import { hubspotClientFor } from "../revenue/hubspot/token-store";
import { pushCrmJob } from "./leads.schema";

const log = createLogger("leads");
const created = z.object({ id: z.string() });

/** HubSpot contact properties from a lead; blank values are left out so existing data stays. */
export function contactProperties(lead: {
  email: string;
  name: string | null;
  phone: string | null;
  company: string | null;
  message: string | null;
}): Record<string, string> {
  const [first, ...rest] = (lead.name ?? "").trim().split(/\s+/).filter(Boolean);
  const props: Record<string, string | undefined> = {
    email: lead.email,
    firstname: first,
    lastname: rest.join(" ") || undefined,
    phone: lead.phone ?? undefined,
    company: lead.company ?? undefined,
    message: lead.message ?? undefined,
  };
  return Object.fromEntries(Object.entries(props).filter((e): e is [string, string] => Boolean(e[1])));
}

/**
 * LEAD-04: creates or updates the lead's HubSpot contact by email. An existing contact is updated
 * only with the fields this lead has (never blanked); a new one also gets lifecycle stage "lead".
 * Permanent failures (no write access, disconnected) are recorded on the lead, not retried.
 */
export const pushCrmRegistration = registerJob(pushCrmJob, async ({ organizationId, input }) => {
  const loaded = await withTenant(organizationId, async (tx) => {
    const lead = await tx.lead.findFirst({ where: { id: input.leadId, organizationId } });
    if (!lead) return null;
    const connection = await tx.crmConnection.findFirst({
      where: { brandId: lead.brandId, provider: "hubspot", pushLeads: true },
      select: { id: true },
    });
    return { lead, connection };
  });
  if (!loaded) return { status: "lead missing" };
  const { lead, connection } = loaded;
  const record = (data: { crmStatus: string; crmContactId?: string | null; crmError?: string | null }) =>
    withTenant(organizationId, (tx) => tx.lead.update({ where: { id: lead.id }, data }));
  if (!connection || lead.status === "spam") {
    await record({ crmStatus: "failed", crmError: lead.status === "spam" ? "Marked as spam" : "Lead push is off" });
    return { status: "skipped" };
  }

  try {
    const client = await hubspotClientFor(organizationId, connection.id, cmsHttp());
    const properties = contactProperties(lead);
    const byEmail = `/crm/v3/objects/contacts/${encodeURIComponent(lead.email)}?idProperty=email`;
    let result = await client.write("PATCH", byEmail, { properties });
    if (result.status === 404) {
      result = await client.write("POST", "/crm/v3/objects/contacts", {
        properties: { ...properties, lifecyclestage: "lead" },
      });
      // Created by someone else in the meantime: update it instead.
      if (result.status === 409) result = await client.write("PATCH", byEmail, { properties });
    }
    const contact = created.safeParse(result.json);
    if (result.status >= 300 || !contact.success)
      throw new HubSpotError(`HubSpot returned HTTP ${result.status}`, false);
    await record({ crmStatus: "sent", crmContactId: contact.data.id, crmError: null });
    log.info({ leadId: lead.id }, "lead pushed to HubSpot");
    return { status: "sent", contactId: contact.data.id };
  } catch (error) {
    if (error instanceof HubSpotError && !error.retryable) {
      await record({ crmStatus: "failed", crmError: error.message });
      return { status: "failed", error: error.message };
    }
    throw error;
  }
});
