import { randomUUID } from "node:crypto";
import { withScheduler, withTenant } from "@statwide/db";
import { enqueueJob, registerSystemJob, type JobQueue } from "@statwide/jobs";
import { getStorage, tenantKey } from "@statwide/storage";
import { processLogJob } from "./process-log.schema";

const HOUR_MS = 60 * 60 * 1000;
/** Hours delivered by a drain are kept (as aggregates) this long, then removed with their import. */
export const DRAIN_RETENTION_DAYS = 90;

/**
 * Turns every finished hour of every drain into one log import: the hour's batches are joined
 * into one stored file, the batches are deleted, and the import is processed (and its file
 * deleted) by the same job as uploads.
 */
export async function flushDrainHours(queue: JobQueue, now = new Date()) {
  const currentHour = new Date(Math.floor(now.getTime() / HOUR_MS) * HOUR_MS);
  const pending = await withScheduler((tx) =>
    tx.logDrainBatch.groupBy({
      by: ["organizationId", "drainId", "hour"],
      where: { hour: { lt: currentHour } },
      orderBy: { hour: "asc" },
      take: 500,
    }),
  );
  const storage = getStorage();
  let imports = 0;
  for (const p of pending) {
    const batches = await withTenant(p.organizationId, (tx) =>
      tx.logDrainBatch.findMany({
        where: { drainId: p.drainId, hour: p.hour },
        include: { drain: { select: { name: true, brandId: true, createdById: true } } },
      }),
    );
    if (!batches.length) continue;
    const parts: Buffer[] = [];
    for (const b of batches) {
      const bytes = await storage.get(b.storageKey);
      if (bytes) parts.push(Buffer.from(bytes));
    }
    const joined = Buffer.concat(parts);
    const id = randomUUID();
    const storageKey = tenantKey(p.organizationId, "logs", id);
    if (joined.length) await storage.put(storageKey, joined, "text/plain");
    const drain = batches[0]!.drain;
    await withTenant(p.organizationId, async (tx) => {
      if (joined.length)
        await tx.logImport.create({
          data: {
            id,
            organizationId: p.organizationId,
            brandId: drain.brandId,
            drainId: p.drainId,
            fileName: `${drain.name}: ${p.hour.toISOString().slice(0, 13)}:00 UTC`.slice(0, 120),
            sizeBytes: joined.length,
            status: "queued",
            storageKey,
            createdById: drain.createdById,
          },
        });
      await tx.logDrainBatch.deleteMany({ where: { id: { in: batches.map((b) => b.id) } } });
    });
    for (const b of batches) await storage.delete(b.storageKey);
    if (joined.length) {
      await enqueueJob(
        queue,
        processLogJob,
        { importId: id },
        { organizationId: p.organizationId, idempotencyKey: id },
      );
      imports++;
    }
  }
  return { hours: pending.length, imports, organizations: [...new Set(pending.map((p) => p.organizationId))] };
}

/** Deletes drain hours older than the retention period, with their aggregates. */
export async function pruneDrainImports(organizationId: string, now = new Date()) {
  const before = new Date(now.getTime() - DRAIN_RETENTION_DAYS * 24 * HOUR_MS);
  return withTenant(organizationId, (tx) =>
    tx.logImport.deleteMany({ where: { drainId: { not: null }, createdAt: { lt: before } } }),
  );
}

/** Every hour at :05 UTC: process the finished hours of all drains, and prune their old hours. */
export function drainFlushDispatcher(queue: JobQueue) {
  return registerSystemJob(
    { name: "website.flush-log-drains", cron: "5 * * * *", timeoutSeconds: 600 },
    async (log) => {
      const result = await flushDrainHours(queue);
      // Organizations with an active drain push every hour, so pruning them here covers retention.
      for (const organizationId of result.organizations) await pruneDrainImports(organizationId);
      if (result.imports) log.info({ hours: result.hours, imports: result.imports }, "log drain hours queued");
    },
  );
}
