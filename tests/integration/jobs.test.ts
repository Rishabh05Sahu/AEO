import { getOwnerDb, resetDatabase, seedBrand } from "@acknowleg/db/testing";
import { requestCrawlerAccessCheck } from "@acknowleg/domain/crawler-access";
import {
  defineJob,
  enqueueJob,
  executeDelivery,
  NonRetryableJobError,
  PgBossQueue,
  registerJob,
  type JobQueue,
} from "@acknowleg/jobs";
import { beforeEach, describe, expect, it } from "vitest";
import { z } from "zod";
import { createTenant, type TenantFixture } from "../setup/fixtures";
import { recordingQueue } from "../setup/recording-queue";

const testJob = defineJob({
  name: "test.echo",
  input: z.object({ value: z.string() }),
  retryLimit: 2,
  retryDelaySeconds: 1,
  timeoutSeconds: 30,
  concurrency: 1,
});

let org: TenantFixture;
beforeEach(async () => {
  await resetDatabase();
  org = await createTenant("Jobs Org");
});

async function enqueueEcho(queue: JobQueue, key = "k1") {
  return enqueueJob(queue, testJob, { value: "hi" }, { organizationId: org.organizationId, idempotencyKey: key });
}

const runOf = (id: string) => getOwnerDb().jobRun.findUniqueOrThrow({ where: { id } });

describe("enqueueJob", () => {
  it("records a queued run and publishes only its id", async () => {
    const queue = recordingQueue();
    const { jobRun, deduplicated } = await enqueueEcho(queue);
    expect(deduplicated).toBe(false);
    expect(jobRun).toMatchObject({ status: "queued", jobName: "test.echo", input: { value: "hi" } });
    expect(queue.sent).toEqual([{ jobRunId: jobRun.id, organizationId: org.organizationId }]);
  });

  it("deduplicates by idempotency key", async () => {
    const queue = recordingQueue();
    const first = await enqueueEcho(queue);
    const second = await enqueueEcho(queue);
    expect(second).toEqual({ jobRun: first.jobRun, deduplicated: true });
    expect(queue.sent).toHaveLength(1);
  });

  it("validates input before recording anything", async () => {
    const queue = recordingQueue();
    await expect(
      enqueueJob(queue, testJob, { value: 1 } as never, { organizationId: org.organizationId, idempotencyKey: "x" }),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
    expect(await getOwnerDb().jobRun.count()).toBe(0);
  });
});

describe("executeDelivery", () => {
  it("runs the handler and records output and progress", async () => {
    const { jobRun } = await enqueueEcho(recordingQueue());
    const registration = registerJob(testJob, async ({ input, setProgress }) => {
      await setProgress(50);
      return { echoed: input.value };
    });
    await executeDelivery(
      registration,
      { jobRunId: jobRun.id, organizationId: org.organizationId },
      { retryCount: 0, retryLimit: 2 },
    );
    expect(await runOf(jobRun.id)).toMatchObject({
      status: "succeeded",
      output: { echoed: "hi" },
      progress: 100,
      attempts: 1,
    });
  });

  it("requeues retryable failures and fails on the last attempt", async () => {
    const { jobRun } = await enqueueEcho(recordingQueue());
    const envelope = { jobRunId: jobRun.id, organizationId: org.organizationId };
    const failing = registerJob(testJob, async () => {
      throw new Error("upstream timeout");
    });

    await expect(executeDelivery(failing, envelope, { retryCount: 0, retryLimit: 2 })).rejects.toThrow(
      "upstream timeout",
    );
    expect(await runOf(jobRun.id)).toMatchObject({ status: "queued", error: { message: "upstream timeout" } });

    await executeDelivery(failing, envelope, { retryCount: 2, retryLimit: 2 });
    expect(await runOf(jobRun.id)).toMatchObject({ status: "failed", attempts: 2 });
  });

  it("does not retry non-retryable errors", async () => {
    const { jobRun } = await enqueueEcho(recordingQueue());
    const fatal = registerJob(testJob, async () => {
      throw new NonRetryableJobError("bad input");
    });
    await executeDelivery(
      fatal,
      { jobRunId: jobRun.id, organizationId: org.organizationId },
      { retryCount: 0, retryLimit: 2 },
    );
    expect((await runOf(jobRun.id)).status).toBe("failed");
  });

  it("ignores redelivery of a completed run", async () => {
    const { jobRun } = await enqueueEcho(recordingQueue());
    let calls = 0;
    const counting = registerJob(testJob, async () => ({ calls: ++calls }));
    const envelope = { jobRunId: jobRun.id, organizationId: org.organizationId };
    await executeDelivery(counting, envelope, { retryCount: 0, retryLimit: 2 });
    await executeDelivery(counting, envelope, { retryCount: 0, retryLimit: 2 });
    expect(calls).toBe(1);
  });

  it("cannot load a run through another organization's envelope", async () => {
    const { jobRun } = await enqueueEcho(recordingQueue());
    const other = await createTenant("Other Org");
    let called = false;
    const spy = registerJob(testJob, async () => {
      called = true;
      return {};
    });
    await executeDelivery(
      spy,
      { jobRunId: jobRun.id, organizationId: other.organizationId },
      { retryCount: 0, retryLimit: 0 },
    );
    expect(called).toBe(false);
    expect((await runOf(jobRun.id)).status).toBe("queued");
  });
});

describe("pg-boss round trip", () => {
  it("delivers a published job to a worker", async () => {
    const connectionString = process.env.DATABASE_APP_URL ?? "";
    const queue = new PgBossQueue({ connectionString, role: "consumer" });
    const registration = registerJob(testJob, async ({ input }) => ({ echoed: input.value }));
    try {
      await queue.work(testJob, (envelope, delivery) => executeDelivery(registration, envelope, delivery));
      const { jobRun } = await enqueueEcho(queue, `roundtrip-${Date.now()}`);
      await expect
        .poll(async () => (await runOf(jobRun.id)).status, { timeout: 15_000, interval: 250 })
        .toBe("succeeded");
    } finally {
      await queue.stop();
    }
  });
});

describe("requestCrawlerAccessCheck", () => {
  it("enforces permissions and tenant ownership of the brand", async () => {
    const queue = recordingQueue();
    const other = await createTenant("Other Org");
    const foreignBrand = await seedBrand(other.organizationId, "other.com");
    const ownBrand = await seedBrand(org.organizationId, "own.com");

    await expect(requestCrawlerAccessCheck(org.ctx, queue, foreignBrand.id)).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    await expect(requestCrawlerAccessCheck({ ...org.ctx, role: "viewer" }, queue, ownBrand.id)).rejects.toMatchObject({
      code: "FORBIDDEN",
    });

    const first = await requestCrawlerAccessCheck(org.ctx, queue, ownBrand.id);
    const again = await requestCrawlerAccessCheck(org.ctx, queue, ownBrand.id);
    expect(again.id).toBe(first.id);
    expect(queue.sent).toHaveLength(1);
  });
});
