import { isUuid, notFound, validationFailed } from "@acknowleg/core";
import { withTenant, type Prisma, type Tx } from "@acknowleg/db";
import { assertPermission, type TenantContext } from "@acknowleg/tenancy";
import { recordAudit } from "../audit";
import { requireBrand } from "../brands/brand.service";
import { parseInput } from "../shared/parse-input";
import { nextRunAfter } from "../visibility/schedule.service";
import { validateDefinition } from "./definition";
import { WORKFLOW_TEMPLATES } from "./templates";
import { createWorkflowSchema, scheduleSchema } from "./workflows.schema";

const toJson = (value: unknown) => value as Prisma.InputJsonValue;

export async function requireWorkflow(tx: Tx, ctx: TenantContext, brandId: string, workflowId: string) {
  await requireBrand(tx, ctx, brandId);
  const workflow = isUuid(workflowId) ? await tx.workflow.findFirst({ where: { id: workflowId, brandId } }) : null;
  if (!workflow) throw notFound("Workflow");
  return workflow;
}

/** Throws the validator's problems as field details the editor can list. */
function validOrThrow(input: unknown) {
  const result = validateDefinition(input);
  if (!result.ok)
    throw validationFailed(`The workflow is not valid: ${result.problems.join("; ")}`, { problems: result.problems });
  return result.definition;
}

/** Creates a workflow from a template or a definition; version 1 becomes current. */
export async function createWorkflow(ctx: TenantContext, brandId: string, input: unknown) {
  assertPermission(ctx, "agent:write");
  const data = parseInput(createWorkflowSchema, input);
  const template = data.template ? WORKFLOW_TEMPLATES[data.template] : undefined;
  if (data.template && !template) throw validationFailed("Unknown template");
  const definition = validOrThrow(template?.definition ?? data.definition);
  return withTenant(ctx.organizationId, async (tx) => {
    await requireBrand(tx, ctx, brandId);
    const workflow = await tx.workflow.create({
      data: { organizationId: ctx.organizationId, brandId, name: data.name, ownerId: ctx.userId },
    });
    const version = await tx.workflowVersion.create({
      data: {
        organizationId: ctx.organizationId,
        workflowId: workflow.id,
        number: 1,
        definition: toJson(definition),
        createdById: ctx.userId,
      },
    });
    await recordAudit(tx, ctx, { action: "workflow.created", targetType: "workflow", targetId: workflow.id });
    return tx.workflow.update({ where: { id: workflow.id }, data: { currentVersionId: version.id } });
  });
}

/** AGT-46: saves a new version; runs already started keep the version they started on. */
export async function saveWorkflowVersion(
  ctx: TenantContext,
  brandId: string,
  workflowId: string,
  definitionInput: unknown,
) {
  assertPermission(ctx, "agent:write");
  const definition = validOrThrow(definitionInput);
  return withTenant(ctx.organizationId, async (tx) => {
    const workflow = await requireWorkflow(tx, ctx, brandId, workflowId);
    const last = await tx.workflowVersion.findFirst({
      where: { workflowId },
      orderBy: { number: "desc" },
      select: { number: true },
    });
    const version = await tx.workflowVersion.create({
      data: {
        organizationId: ctx.organizationId,
        workflowId,
        number: (last?.number ?? 0) + 1,
        definition: toJson(definition),
        createdById: ctx.userId,
      },
    });
    await tx.workflow.update({ where: { id: workflow.id }, data: { currentVersionId: version.id } });
    await recordAudit(tx, ctx, {
      action: "workflow.version_saved",
      targetType: "workflow",
      targetId: workflow.id,
      metadata: { version: version.number },
    });
    return version;
  });
}

/** AGT-28: daily or weekly runs as the member who sets the schedule (they become the owner). */
export async function setWorkflowSchedule(ctx: TenantContext, brandId: string, workflowId: string, input: unknown) {
  assertPermission(ctx, "agent:run");
  const { schedule } = parseInput(scheduleSchema, input);
  await withTenant(ctx.organizationId, async (tx) => {
    const workflow = await requireWorkflow(tx, ctx, brandId, workflowId);
    await tx.workflow.update({
      where: { id: workflow.id },
      data:
        schedule === "off"
          ? { schedule: null, nextRunAt: null }
          : { schedule, nextRunAt: nextRunAfter(new Date(), schedule), ownerId: ctx.userId },
    });
    await recordAudit(tx, ctx, {
      action: "workflow.schedule_set",
      targetType: "workflow",
      targetId: workflow.id,
      metadata: { schedule },
    });
  });
}

export async function setWorkflowStatus(
  ctx: TenantContext,
  brandId: string,
  workflowId: string,
  status: "active" | "paused" | "archived",
) {
  assertPermission(ctx, "agent:write");
  await withTenant(ctx.organizationId, async (tx) => {
    const workflow = await requireWorkflow(tx, ctx, brandId, workflowId);
    await tx.workflow.update({ where: { id: workflow.id }, data: { status } });
    await recordAudit(tx, ctx, { action: `workflow.${status}`, targetType: "workflow", targetId: workflow.id });
  });
}
