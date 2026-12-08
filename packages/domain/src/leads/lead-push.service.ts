import { notFound, validationFailed } from "@acknowleg/core";
import { withTenant } from "@acknowleg/db";
import { assertPermission, type TenantContext } from "@acknowleg/tenancy";
import { recordAudit } from "../audit";
import { CONTACTS_WRITE_SCOPE } from "../revenue/hubspot/oauth";

/**
 * LEAD-04 switch: send new leads to the brand's HubSpot. Needs a live connection that was granted
 * contact write access; otherwise the admin is told to reconnect.
 */
export async function setLeadPush(ctx: TenantContext, brandId: string, enabled: boolean): Promise<void> {
  assertPermission(ctx, "revenue:manage");
  await withTenant(ctx.organizationId, async (tx) => {
    const connection = await tx.crmConnection.findFirst({
      where: { organizationId: ctx.organizationId, brandId, provider: "hubspot" },
      select: { id: true, secret: true, scopes: true },
    });
    if (!connection) throw notFound("HubSpot connection");
    if (enabled && (!connection.secret || !connection.scopes.includes(CONTACTS_WRITE_SCOPE))) {
      throw validationFailed("Reconnect HubSpot and approve contact access to send leads to HubSpot");
    }
    await tx.crmConnection.update({ where: { id: connection.id }, data: { pushLeads: enabled } });
    await recordAudit(tx, ctx, {
      action: enabled ? "revenue.lead_push_enabled" : "revenue.lead_push_disabled",
      targetType: "crm_connection",
      targetId: connection.id,
    });
  });
}
