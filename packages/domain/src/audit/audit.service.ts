import { withTenant } from "@acknowleg/db";
import { assertPermission, type TenantContext } from "@acknowleg/tenancy";

const RECENT_AUDIT_LIMIT = 100;

export async function listRecentAuditLogs(ctx: TenantContext) {
  assertPermission(ctx, "audit:read");
  return withTenant(ctx.organizationId, (tx) =>
    tx.auditLog.findMany({
      where: { organizationId: ctx.organizationId },
      orderBy: { createdAt: "desc" },
      take: RECENT_AUDIT_LIMIT,
    }),
  );
}
