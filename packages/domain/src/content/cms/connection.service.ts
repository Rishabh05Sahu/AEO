import { isUuid, notFound, validationFailed } from "@acknowleg/core";
import { encryptSecret, secretsConfigured } from "@acknowleg/core/secrets";
import { withTenant, type Tx } from "@acknowleg/db";
import { enqueueJob, type JobQueue } from "@acknowleg/jobs";
import { assertPermission, type TenantContext } from "@acknowleg/tenancy";
import { recordAudit } from "../../audit";
import { requireBrand } from "../../brands/brand.service";
import { parseInput } from "../../shared/parse-input";
import { connectionInputSchema, verifyConnectionJob } from "../content.schema";

/** The secret is bound to the organization: a ciphertext copied to another tenant cannot be opened. */
export const secretContext = (organizationId: string) => `cms:${organizationId}`;

export const CONNECTION_FIELDS = {
  id: true,
  kind: true,
  siteUrl: true,
  username: true,
  status: true,
  statusMessage: true,
  config: true,
  verifiedAt: true,
  createdAt: true,
} as const;

async function requireConnection(tx: Tx, brandId: string, connectionId: string) {
  const connection = isUuid(connectionId)
    ? await tx.cmsConnection.findFirst({ where: { id: connectionId, brandId } })
    : null;
  if (!connection) throw notFound("Connection");
  return connection;
}

async function queueVerification(ctx: TenantContext, queue: JobQueue, connectionId: string) {
  await enqueueJob(
    queue,
    verifyConnectionJob,
    { connectionId },
    { organizationId: ctx.organizationId, createdById: ctx.userId, idempotencyKey: `${connectionId}:${Date.now()}` },
  );
}

/** Stores a WordPress site with an application password (encrypted) and checks it in the worker. */
export async function createConnection(ctx: TenantContext, queue: JobQueue, brandId: string, input: unknown) {
  assertPermission(ctx, "integration:manage");
  const data = parseInput(connectionInputSchema, input);
  if (!secretsConfigured()) {
    throw validationFailed("Credential storage is not configured on this server (SECRETS_ENCRYPTION_KEY)");
  }
  const connection = await withTenant(ctx.organizationId, async (tx) => {
    await requireBrand(tx, ctx, brandId);
    const created = await tx.cmsConnection.create({
      data: {
        organizationId: ctx.organizationId,
        brandId,
        siteUrl: data.siteUrl,
        username: data.username,
        secret: encryptSecret(data.applicationPassword, secretContext(ctx.organizationId)),
        status: "verifying",
        createdById: ctx.userId,
      },
      select: CONNECTION_FIELDS,
    });
    await recordAudit(tx, ctx, {
      action: "content.cms_connected",
      targetType: "cms_connection",
      targetId: created.id,
      metadata: { siteUrl: data.siteUrl, username: data.username },
    });
    return created;
  });
  await queueVerification(ctx, queue, connection.id);
  return connection;
}

/** Checks the stored credentials again. */
export async function reverifyConnection(ctx: TenantContext, queue: JobQueue, brandId: string, connectionId: string) {
  assertPermission(ctx, "integration:manage");
  await withTenant(ctx.organizationId, async (tx) => {
    await requireBrand(tx, ctx, brandId);
    const connection = await requireConnection(tx, brandId, connectionId);
    if (!connection.secret) throw validationFailed("This connection was disconnected; add it again");
    await tx.cmsConnection.update({ where: { id: connection.id }, data: { status: "verifying" } });
  });
  await queueVerification(ctx, queue, connectionId);
}

/** Forgets the credentials; the connection stays for publication history. */
export async function disconnectConnection(ctx: TenantContext, brandId: string, connectionId: string) {
  assertPermission(ctx, "integration:manage");
  await withTenant(ctx.organizationId, async (tx) => {
    await requireBrand(tx, ctx, brandId);
    const connection = await requireConnection(tx, brandId, connectionId);
    await tx.cmsConnection.update({
      where: { id: connection.id },
      data: { secret: null, status: "disconnected", statusMessage: null },
    });
    await recordAudit(tx, ctx, {
      action: "content.cms_disconnected",
      targetType: "cms_connection",
      targetId: connection.id,
    });
  });
}
