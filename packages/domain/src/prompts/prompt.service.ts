import { conflict, isUuid, notFound } from "@statwide/core";
import { isUniqueViolation, withTenant, type Prompt, type Tx } from "@statwide/db";
import { assertPermission, type TenantContext } from "@statwide/tenancy";
import { recordAudit } from "../audit";
import { requireBrand } from "../brands/brand.service";
import { parseInput } from "../shared/parse-input";
import { getLimit } from "../usage";
import { createPromptSchema, updatePromptSchema } from "./prompt.schema";

const DUPLICATE_PROMPT = "This prompt is already tracked for this brand and country";

export async function listPrompts(ctx: TenantContext, brandId: string) {
  assertPermission(ctx, "brand:read");
  return withTenant(ctx.organizationId, async (tx) => {
    await requireBrand(tx, ctx, brandId);
    return tx.prompt.findMany({
      where: { organizationId: ctx.organizationId, brandId },
      orderBy: [{ isActive: "desc" }, { createdAt: "asc" }],
    });
  });
}

export async function createPrompt(ctx: TenantContext, brandId: string, input: unknown) {
  assertPermission(ctx, "prompt:write");
  const data = parseInput(createPromptSchema, input);
  return mapDuplicate(() =>
    withTenant(ctx.organizationId, async (tx) => {
      await requireBrand(tx, ctx, brandId);
      return insertPrompt(tx, ctx, brandId, data);
    }),
  );
}

/** Creates an active prompt inside the caller's tenant transaction (limit check + audit). */
export async function insertPrompt(
  tx: Tx,
  ctx: TenantContext,
  brandId: string,
  data: { text: string; country: string; language?: string },
): Promise<Prompt> {
  await assertActivePromptCapacity(tx, ctx.organizationId);
  const prompt = await tx.prompt.create({ data: { ...data, organizationId: ctx.organizationId, brandId } });
  await recordAudit(tx, ctx, { action: "prompt.created", targetType: "prompt", targetId: prompt.id });
  return prompt;
}

export async function updatePrompt(ctx: TenantContext, promptId: string, input: unknown) {
  assertPermission(ctx, "prompt:write");
  const data = parseInput(updatePromptSchema, input);
  return mapDuplicate(() =>
    withTenant(ctx.organizationId, async (tx) => {
      const current = await requirePrompt(tx, ctx, promptId);
      if (data.isActive && !current.isActive) await assertActivePromptCapacity(tx, ctx.organizationId);
      const prompt = await tx.prompt.update({ where: { id: promptId }, data });
      await recordAudit(tx, ctx, { action: "prompt.updated", targetType: "prompt", targetId: promptId });
      return prompt;
    }),
  );
}

export async function deletePrompt(ctx: TenantContext, promptId: string) {
  assertPermission(ctx, "prompt:write");
  await withTenant(ctx.organizationId, async (tx) => {
    await requirePrompt(tx, ctx, promptId);
    if (await tx.promptRun.count({ where: { promptId } })) {
      throw conflict("This prompt has answer history. Pause it instead of deleting it.");
    }
    await tx.prompt.delete({ where: { id: promptId } });
    await recordAudit(tx, ctx, { action: "prompt.deleted", targetType: "prompt", targetId: promptId });
  });
}

async function assertActivePromptCapacity(tx: Tx, organizationId: string): Promise<void> {
  const [active, limit] = await Promise.all([
    tx.prompt.count({ where: { organizationId, isActive: true } }),
    getLimit(tx, organizationId, "prompts.active"),
  ]);
  if (active >= limit) throw conflict(`Your organization already tracks the maximum of ${limit} active prompts`);
}

async function requirePrompt(tx: Tx, ctx: TenantContext, promptId: string): Promise<Prompt> {
  const prompt = isUuid(promptId)
    ? await tx.prompt.findFirst({ where: { id: promptId, organizationId: ctx.organizationId } })
    : null;
  if (!prompt) throw notFound("Prompt");
  return prompt;
}

export async function mapDuplicate<T>(operation: () => Promise<T>): Promise<T> {
  try {
    return await operation();
  } catch (error) {
    if (isUniqueViolation(error)) throw conflict(DUPLICATE_PROMPT);
    throw error;
  }
}
