import { AnswerEngineError, CONTENT_WRITER_VERSION, getContentWriter } from "@acknowleg/answer-engines";
import { withTenant, type Prisma } from "@acknowleg/db";
import { NonRetryableJobError, registerJob } from "@acknowleg/jobs";
import { tenantKey } from "@acknowleg/storage";
import { meteredModelCall } from "../competitors/model-call";
import { generateDraftJob } from "./content.schema";
import { evidenceForDraft } from "./draft-context";
import { blocksToMarkdown } from "./markdown";
import { createVersion } from "./versions";

const toJson = (value: unknown) => value as Prisma.InputJsonValue;

/** Writes a draft from the brief and evidence, stores it as a new version and records why it failed if it does. */
export const generateDraftRegistration = registerJob(generateDraftJob, async (ctx) => {
  const { organizationId, input } = ctx;
  const setStatus = (generationStatus: string | null, generationError: string | null = null) =>
    withTenant(organizationId, (tx) =>
      tx.contentDocument.updateMany({ where: { id: input.documentId }, data: { generationStatus, generationError } }),
    );
  try {
    const writer = getContentWriter();
    if (!writer) throw new NonRetryableJobError("No AI model is configured to write drafts");
    const context = await evidenceForDraft(organizationId, input.documentId);
    if (!context) throw new NonRetryableJobError("Document no longer exists");
    await setStatus("running");

    const raw = await meteredModelCall({
      organizationId,
      jobRunId: ctx.jobRunId,
      storageKey: tenantKey(organizationId, "content", input.documentId, `${ctx.jobRunId}.json`),
      call: () => writer.write(context.request),
      usage: (r) => writer.parse(r).usage,
    });
    if (!raw) throw new NonRetryableJobError("Monthly answer-engine call limit reached");
    const draft = writer.parse(raw);

    const version = await withTenant(organizationId, async (tx) => {
      const document = await tx.contentDocument.update({
        where: { id: input.documentId },
        data: { evidence: toJson(context.evidence), generationStatus: null, generationError: null },
      });
      return createVersion(tx, {
        organizationId,
        document,
        brandDomain: context.brandDomain,
        body: blocksToMarkdown(draft.blocks),
        metaDescription: draft.metaDescription.slice(0, 300),
        origin: "generated",
        createdById: input.requestedById,
        generation: { engine: raw.engine, model: raw.model, writerVersion: CONTENT_WRITER_VERSION },
      });
    });
    return { versionId: version.id, number: version.number, evidence: context.evidence.length };
  } catch (error) {
    const final =
      ctx.isFinalAttempt ||
      error instanceof NonRetryableJobError ||
      (error instanceof AnswerEngineError && !error.retryable);
    const message = error instanceof Error ? error.message : String(error);
    await setStatus(final ? "failed" : "queued", message.slice(0, 500));
    if (error instanceof AnswerEngineError && !error.retryable) throw new NonRetryableJobError(message);
    throw error;
  }
});
