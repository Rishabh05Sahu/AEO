import { isUuid, notFound, validationFailed } from "@acknowleg/core";
import { withTenant, type Tx } from "@acknowleg/db";
import { assertPermission, type TenantContext } from "@acknowleg/tenancy";
import { z } from "zod";
import { recordAudit } from "../audit";
import { parseInput } from "../shared/parse-input";
import { SKILL_LIBRARY } from "./library";

export const SKILL_KINDS = [
  "writing_guidelines",
  "content_standards",
  "research_procedure",
  "reporting_template",
  "marketing_procedure",
  "other",
] as const;
export const MAX_SKILL_CHARS = 8000;

const body = z.string().trim().min(10).max(MAX_SKILL_CHARS);
const createSchema = z.union([
  z.object({ name: z.string().trim().min(3).max(100), kind: z.enum(SKILL_KINDS), body }),
  z.object({ libraryKey: z.string() }),
]);

async function requireSkill(tx: Tx, skillId: string) {
  const skill = isUuid(skillId) ? await tx.skill.findFirst({ where: { id: skillId } }) : null;
  if (!skill) throw notFound("Skill");
  return skill;
}

/** The current version of a skill, for the system to insert as instructions (never from external data). */
export async function currentSkillVersion(tx: Tx, skillId: string) {
  const skill = await requireSkill(tx, skillId);
  if (skill.archived || !skill.currentVersionId) throw validationFailed("That skill is archived");
  return tx.skillVersion.findUniqueOrThrow({ where: { id: skill.currentVersionId } });
}

/** COL-10..16: a new skill, or an editable copy of a platform library skill (COL-17). */
export async function createSkill(ctx: TenantContext, input: unknown) {
  assertPermission(ctx, "skill:write");
  const data = parseInput(createSchema, input);
  const source =
    "libraryKey" in data
      ? SKILL_LIBRARY.find((s) => s.key === data.libraryKey)
      : { name: data.name, kind: data.kind, body: data.body };
  if (!source) throw validationFailed("Unknown library skill");
  return withTenant(ctx.organizationId, async (tx) => {
    const skill = await tx.skill.create({
      data: { organizationId: ctx.organizationId, name: source.name, kind: source.kind, createdById: ctx.userId },
    });
    const version = await tx.skillVersion.create({
      data: {
        organizationId: ctx.organizationId,
        skillId: skill.id,
        number: 1,
        body: source.body,
        createdById: ctx.userId,
      },
    });
    await recordAudit(tx, ctx, { action: "skill.created", targetType: "skill", targetId: skill.id });
    return tx.skill.update({ where: { id: skill.id }, data: { currentVersionId: version.id } });
  });
}

/** A new version; cells and runs keep the version they were computed with. */
export async function saveSkillVersion(ctx: TenantContext, skillId: string, input: unknown) {
  assertPermission(ctx, "skill:write");
  const text = parseInput(z.object({ body }), input).body;
  return withTenant(ctx.organizationId, async (tx) => {
    const skill = await requireSkill(tx, skillId);
    const last = await tx.skillVersion.findFirst({
      where: { skillId },
      orderBy: { number: "desc" },
      select: { number: true },
    });
    const version = await tx.skillVersion.create({
      data: {
        organizationId: ctx.organizationId,
        skillId,
        number: (last?.number ?? 0) + 1,
        body: text,
        createdById: ctx.userId,
      },
    });
    await tx.skill.update({ where: { id: skill.id }, data: { currentVersionId: version.id, archived: false } });
    await recordAudit(tx, ctx, {
      action: "skill.version_saved",
      targetType: "skill",
      targetId: skill.id,
      metadata: { version: version.number },
    });
    return version;
  });
}

export async function archiveSkill(ctx: TenantContext, skillId: string) {
  assertPermission(ctx, "skill:write");
  await withTenant(ctx.organizationId, async (tx) => {
    const skill = await requireSkill(tx, skillId);
    await tx.skill.update({ where: { id: skill.id }, data: { archived: true } });
  });
}

export async function listSkills(ctx: TenantContext) {
  assertPermission(ctx, "org:read");
  return withTenant(ctx.organizationId, async (tx) => {
    const skills = await tx.skill.findMany({
      orderBy: { name: "asc" },
      include: { versions: { orderBy: { number: "desc" }, take: 10 } },
    });
    return {
      skills,
      library: SKILL_LIBRARY.map(({ key, name, kind }) => ({ key, name, kind })),
    };
  });
}
