import type { Prisma, Tx } from "@acknowleg/db";
import type { TenantContext } from "@acknowleg/tenancy";

export interface AuditEntry {
  action: string;
  targetType: string;
  targetId?: string;
  metadata?: Prisma.InputJsonObject;
}

/** Append an audit record inside the caller's tenant transaction, so it commits atomically. */
export async function recordAudit(tx: Tx, ctx: TenantContext, entry: AuditEntry): Promise<void> {
  await tx.auditLog.create({
    data: {
      organizationId: ctx.organizationId,
      actorUserId: ctx.userId,
      action: entry.action,
      targetType: entry.targetType,
      targetId: entry.targetId ?? null,
      metadata: entry.metadata ?? {},
    },
  });
}
