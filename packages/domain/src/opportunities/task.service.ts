import { isUuid, notFound } from "@acknowleg/core";
import { withTenant } from "@acknowleg/db";
import { assertPermission, type TenantContext } from "@acknowleg/tenancy";
import { requireBrand } from "../brands/brand.service";
import { parseInput } from "../shared/parse-input";
import { taskInputSchema, taskUpdateSchema } from "./opportunities.schema";
import { logActivity, requireMember, requireProject } from "./project.service";

/** AGT-16..18: adds a task with an optional assignee and due date. */
export async function addTask(ctx: TenantContext, brandId: string, projectId: string, input: unknown) {
  assertPermission(ctx, "project:write");
  const data = parseInput(taskInputSchema, input);
  return withTenant(ctx.organizationId, async (tx) => {
    await requireBrand(tx, ctx, brandId);
    const project = await requireProject(tx, brandId, projectId);
    const task = await tx.projectTask.create({
      data: {
        organizationId: ctx.organizationId,
        projectId: project.id,
        title: data.title,
        assigneeId: await requireMember(tx, ctx.organizationId, data.assigneeId),
        dueDate: data.dueDate ? new Date(`${data.dueDate}T00:00:00Z`) : null,
        createdById: ctx.userId,
      },
    });
    await logActivity(tx, ctx, project.id, "task_added", task.title);
    return task;
  });
}

/** Changes a task's status, assignee or due date; completion time is recorded. */
export async function updateTask(
  ctx: TenantContext,
  brandId: string,
  projectId: string,
  taskId: string,
  input: unknown,
) {
  assertPermission(ctx, "project:write");
  const data = parseInput(taskUpdateSchema, input);
  return withTenant(ctx.organizationId, async (tx) => {
    await requireBrand(tx, ctx, brandId);
    const project = await requireProject(tx, brandId, projectId);
    const task = isUuid(taskId)
      ? await tx.projectTask.findFirst({ where: { id: taskId, projectId: project.id } })
      : null;
    if (!task) throw notFound("Task");
    const updated = await tx.projectTask.update({
      where: { id: task.id },
      data: {
        ...(data.status ? { status: data.status, completedAt: data.status === "done" ? new Date() : null } : {}),
        ...(data.assigneeId !== undefined
          ? { assigneeId: await requireMember(tx, ctx.organizationId, data.assigneeId) }
          : {}),
        ...(data.dueDate !== undefined ? { dueDate: data.dueDate ? new Date(`${data.dueDate}T00:00:00Z`) : null } : {}),
      },
    });
    if (data.status && data.status !== task.status) {
      await logActivity(tx, ctx, project.id, data.status === "done" ? "task_done" : `task_${data.status}`, task.title);
    }
    return updated;
  });
}
