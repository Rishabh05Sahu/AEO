import { conflict, isUuid, notFound, validationFailed } from "@acknowleg/core";
import { withTenant, type Tx } from "@acknowleg/db";
import { assertPermission, type TenantContext } from "@acknowleg/tenancy";
import { recordAudit } from "../audit";
import { requireBrand } from "../brands/brand.service";
import { parseInput } from "../shared/parse-input";
import { trackMetric } from "./metric.service";
import { commentInputSchema, projectInputSchema } from "./opportunities.schema";
import { parseMetric, requireOpportunity } from "./opportunity.service";

const day = (value: string | undefined) => (value ? new Date(`${value}T00:00:00Z`) : null);

export async function requireProject(tx: Tx, brandId: string, projectId: string) {
  const project = isUuid(projectId) ? await tx.project.findFirst({ where: { id: projectId, brandId } }) : null;
  if (!project) throw notFound("Project");
  return project;
}

/** Owners and assignees must be members of the organization. */
export async function requireMember(tx: Tx, organizationId: string, userId: string | undefined | null) {
  if (!userId) return null;
  const member = await tx.membership.findFirst({ where: { organizationId, userId }, select: { userId: true } });
  if (!member) throw validationFailed("That person is not a member of this organization");
  return member.userId;
}

export async function logActivity(tx: Tx, ctx: TenantContext, projectId: string, action: string, detail = "") {
  await tx.projectActivity.create({
    data: { organizationId: ctx.organizationId, projectId, actorId: ctx.userId, action, detail: detail.slice(0, 500) },
  });
}

/** AGT-14/15/17/18: a project with an objective, owner and due date. */
export async function createProject(ctx: TenantContext, brandId: string, input: unknown) {
  assertPermission(ctx, "project:write");
  const data = parseInput(projectInputSchema, input);
  return withTenant(ctx.organizationId, async (tx) => {
    await requireBrand(tx, ctx, brandId);
    const project = await tx.project.create({
      data: {
        organizationId: ctx.organizationId,
        brandId,
        name: data.name,
        objective: data.objective,
        ownerId: (await requireMember(tx, ctx.organizationId, data.ownerId)) ?? ctx.userId,
        dueDate: day(data.dueDate),
        createdById: ctx.userId,
      },
    });
    await logActivity(tx, ctx, project.id, "created", project.name);
    await recordAudit(tx, ctx, { action: "project.created", targetType: "project", targetId: project.id });
    return project;
  });
}

/**
 * AGT-13: turns an opportunity into a project with its suggestion as the first task and its
 * metric tracked from a baseline measured now.
 */
export async function convertOpportunity(
  ctx: TenantContext,
  brandId: string,
  opportunityId: string,
  input: unknown = {},
) {
  assertPermission(ctx, "project:write");
  const overrides = parseInput(projectInputSchema.partial(), input);
  return withTenant(ctx.organizationId, async (tx) => {
    const brand = await requireBrand(tx, ctx, brandId);
    const opportunity = await requireOpportunity(tx, brandId, opportunityId);
    if (opportunity.status === "converted") throw conflict("This opportunity already has a project");
    const project = await tx.project.create({
      data: {
        organizationId: ctx.organizationId,
        brandId,
        name: overrides.name ?? opportunity.title.slice(0, 150),
        objective: overrides.objective ?? opportunity.reason,
        ownerId: (await requireMember(tx, ctx.organizationId, overrides.ownerId)) ?? ctx.userId,
        dueDate: day(overrides.dueDate),
        createdById: ctx.userId,
      },
    });
    await tx.projectTask.create({
      data: {
        organizationId: ctx.organizationId,
        projectId: project.id,
        title: opportunity.suggestion.slice(0, 300),
        createdById: ctx.userId,
      },
    });
    const metric = parseMetric(opportunity.metric);
    if (metric) await trackMetric(tx, ctx, { id: brand.id, domain: brand.domain }, project.id, metric);
    await tx.opportunity.update({
      where: { id: opportunity.id },
      data: { status: "converted", projectId: project.id, decidedById: ctx.userId },
    });
    await logActivity(tx, ctx, project.id, "created_from_opportunity", opportunity.title);
    await recordAudit(tx, ctx, {
      action: "opportunity.converted",
      targetType: "opportunity",
      targetId: opportunity.id,
      metadata: { projectId: project.id },
    });
    return project;
  });
}

export async function setProjectStatus(
  ctx: TenantContext,
  brandId: string,
  projectId: string,
  status: "active" | "completed" | "archived",
) {
  assertPermission(ctx, "project:write");
  await withTenant(ctx.organizationId, async (tx) => {
    await requireBrand(tx, ctx, brandId);
    const project = await requireProject(tx, brandId, projectId);
    await tx.project.update({ where: { id: project.id }, data: { status } });
    await logActivity(tx, ctx, project.id, `status_${status}`);
  });
}

/** AGT-21: a comment; every member who can see the brand can comment. */
export async function addProjectComment(ctx: TenantContext, brandId: string, projectId: string, input: unknown) {
  assertPermission(ctx, "project:write");
  const { body } = parseInput(commentInputSchema, input);
  await withTenant(ctx.organizationId, async (tx) => {
    await requireBrand(tx, ctx, brandId);
    const project = await requireProject(tx, brandId, projectId);
    await tx.projectComment.create({
      data: { organizationId: ctx.organizationId, projectId: project.id, authorId: ctx.userId, body },
    });
    await logActivity(tx, ctx, project.id, "commented");
  });
}
