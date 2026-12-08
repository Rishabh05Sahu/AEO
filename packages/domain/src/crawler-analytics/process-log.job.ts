import { withTenant } from "@acknowleg/db";
import { NonRetryableJobError, registerJob } from "@acknowleg/jobs";
import { getStorage } from "@acknowleg/storage";
import { createAggregator } from "./aggregate";
import { processLogJob } from "./process-log.schema";
import { RANGE_SOURCES } from "./ip-ranges";
import { loadVerifier } from "./range-loader";
import { LogTooLargeError, readLogEntries } from "./read-log";

const day = (value: string) => new Date(`${value}T00:00:00Z`);

export const processLogRegistration = registerJob(processLogJob, async (ctx) => {
  const { organizationId } = ctx;
  const record = await withTenant(organizationId, (tx) =>
    tx.logImport.findFirst({ where: { id: ctx.input.importId, organizationId } }),
  );
  if (!record) throw new NonRetryableJobError("Log import no longer exists");
  if (record.status === "processed" || !record.storageKey) return { skipped: "already processed" };
  const storage = getStorage();
  const forget = async (status: "processed" | "failed", data: Record<string, unknown>) => {
    await storage.delete(record.storageKey!);
    await withTenant(organizationId, (tx) =>
      tx.logImport.update({
        where: { id: record.id },
        data: { ...data, status, storageKey: null, processedAt: new Date() },
      }),
    );
  };

  try {
    const bytes = await storage.get(record.storageKey);
    if (!bytes) throw new NonRetryableJobError("The uploaded file is missing");
    // Range files for every verifiable crawler up front (cached), so the log is read in one pass.
    const aggregator = createAggregator(await loadVerifier(Object.keys(RANGE_SOURCES)));
    const counts = { lines: 0 };
    try {
      for await (const entry of readLogEntries(bytes, counts)) aggregator.add(entry);
    } catch (error) {
      throw new NonRetryableJobError(
        error instanceof LogTooLargeError ? error.message : "The file could not be read (corrupt or not a log)",
      );
    }
    const result = aggregator.result();
    if (result.parsed === 0) throw new NonRetryableJobError("No lines in Apache/nginx combined log format were found");
    const base = { organizationId, brandId: record.brandId, importId: record.id };
    const summary = {
      lines: counts.lines,
      parsed: result.parsed,
      crawlerHits: result.crawlerHits,
      referralVisits: result.referralVisits,
      firstSeen: result.first,
      lastSeen: result.last,
    };
    // Aggregates and "processed" commit together, so a retry can never count a file twice.
    await withTenant(organizationId, async (tx) => {
      await tx.crawlerDay.createMany({ data: result.crawlerDays.map((d) => ({ ...base, ...d, day: day(d.day) })) });
      await tx.crawlerPath.createMany({ data: result.crawlerPaths.map((p) => ({ ...base, ...p })) });
      await tx.aiReferral.createMany({ data: result.referrals.map((r) => ({ ...base, ...r, day: day(r.day) })) });
      await tx.logImport.update({
        where: { id: record.id },
        data: { ...summary, status: "processed", storageKey: null, processedAt: new Date() },
      });
    });
    await storage.delete(record.storageKey).catch((error: unknown) => {
      ctx.log.error({ err: error, importId: record.id }, "could not delete processed log file");
    });
    return summary;
  } catch (error) {
    // The file holds IP addresses: never keep it after the last attempt, even on failure.
    if (error instanceof NonRetryableJobError || ctx.isFinalAttempt) {
      await forget("failed", { errorMessage: (error instanceof Error ? error.message : String(error)).slice(0, 500) });
    }
    throw error;
  }
});
