import type { ContentType } from "@acknowleg/answer-engines";
import type { Prisma, Tx } from "@acknowleg/db";
import { z } from "zod";
import { storedBriefSchema } from "./content.schema";
import { scoreContent } from "./score";
import { unsupportedNumbers } from "./verify-numbers";

const evidenceSchema = z.array(z.object({ id: z.string(), text: z.string(), link: z.string().nullable() }));
const toJson = (value: unknown) => value as Prisma.InputJsonValue;

export const parseEvidence = (value: unknown) => evidenceSchema.parse(value);
export const parseBrief = (value: unknown) => storedBriefSchema.parse(value);

/** The questions a draft must answer: the brief's own plus the texts of its target prompts. */
export async function briefQuestions(tx: Tx, brandId: string, brief: z.output<typeof storedBriefSchema>) {
  const prompts = brief.promptIds.length
    ? await tx.prompt.findMany({ where: { id: { in: brief.promptIds }, brandId }, select: { text: true } })
    : [];
  return [...new Set([...prompts.map((p) => p.text), ...brief.questions])];
}

interface NewVersion {
  organizationId: string;
  document: { id: string; brandId: string; type: ContentType; title: string; brief: unknown; evidence: unknown };
  brandDomain: string;
  body: string;
  metaDescription: string;
  origin: "generated" | "edited" | "restored";
  createdById: string | null;
  generation?: { engine: string; model: string; writerVersion: string };
}

/**
 * Stores the next version with its fact flags (numbers no evidence contains) and its rule-based
 * score, both computed by code from the text, so generated and edited drafts are judged alike.
 */
export async function createVersion(tx: Tx, input: NewVersion) {
  const { document } = input;
  const evidence = parseEvidence(document.evidence);
  const flags = unsupportedNumbers(
    input.body,
    evidence.map((e) => e.text),
    document.title,
  );
  const score = scoreContent({
    body: input.body,
    metaDescription: input.metaDescription,
    type: document.type,
    questions: await briefQuestions(tx, document.brandId, parseBrief(document.brief)),
    brandDomain: input.brandDomain,
    flagCount: flags.length,
  });
  const last = await tx.contentVersion.findFirst({
    where: { documentId: document.id },
    orderBy: { number: "desc" },
    select: { number: true },
  });
  return tx.contentVersion.create({
    data: {
      organizationId: input.organizationId,
      documentId: document.id,
      number: (last?.number ?? 0) + 1,
      body: input.body,
      metaDescription: input.metaDescription,
      origin: input.origin,
      flags: toJson(flags),
      score: toJson(score),
      engine: input.generation?.engine ?? null,
      model: input.generation?.model ?? null,
      writerVersion: input.generation?.writerVersion ?? null,
      createdById: input.createdById,
    },
  });
}
