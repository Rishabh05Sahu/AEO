import { isUuid, notFound } from "@acknowleg/core";
import { withTenant } from "@acknowleg/db";
import { assertPermission, type TenantContext } from "@acknowleg/tenancy";
import { requireBrand } from "../brands/brand.service";
import { definitionSchema } from "./definition";
import { WORKFLOW_TEMPLATES } from "./templates";
import { requireWorkflow } from "./workflow.service";

export async function listWorkflows(ctx: TenantContext, brandId: string) {
  assertPermission(ctx, "brand:read");
  return withTenant(ctx.organizationId, async (tx) => {
    await requireBrand(tx, ctx, brandId);
    const [workflows, approvals] = await Promise.all([
      tx.workflow.findMany({
        where: { brandId, status: { not: "archived" } },
        orderBy: { createdAt: "desc" },
        include: {
          runs: { orderBy: { createdAt: "desc" }, take: 1, select: { id: true, status: true, createdAt: true } },
        },
      }),
      tx.approvalRequest.findMany({
        where: { status: "pending", run: { brandId } },
        orderBy: { createdAt: "asc" },
        include: { run: { select: { id: true, workflow: { select: { name: true } } } } },
      }),
    ]);
    const templates = Object.entries(WORKFLOW_TEMPLATES).map(([key, t]) => ({
      key,
      name: t.name,
      description: t.description,
    }));
    return { workflows, approvals, templates };
  });
}

export async function getWorkflow(ctx: TenantContext, brandId: string, workflowId: string) {
  assertPermission(ctx, "brand:read");
  return withTenant(ctx.organizationId, async (tx) => {
    const workflow = await requireWorkflow(tx, ctx, brandId, workflowId);
    const [versions, runs] = await Promise.all([
      tx.workflowVersion.findMany({ where: { workflowId }, orderBy: { number: "desc" }, take: 20 }),
      tx.workflowRun.findMany({ where: { workflowId }, orderBy: { createdAt: "desc" }, take: 30 }),
    ]);
    const current = versions.find((v) => v.id === workflow.currentVersionId) ?? versions[0]!;
    return {
      workflow,
      current: { ...current, definition: definitionSchema.parse(current.definition) },
      versions,
      runs,
    };
  });
}

/** AGT-44/45: a run with every step's input, output, duration, cost and error, and its approvals. */
export async function getRun(ctx: TenantContext, brandId: string, runId: string) {
  assertPermission(ctx, "brand:read");
  return withTenant(ctx.organizationId, async (tx) => {
    await requireBrand(tx, ctx, brandId);
    const run = isUuid(runId)
      ? await tx.workflowRun.findFirst({
          where: { id: runId, brandId },
          include: {
            workflow: { select: { id: true, name: true } },
            version: { select: { number: true, definition: true } },
            steps: { orderBy: { startedAt: "asc" } },
            approvals: { orderBy: { createdAt: "asc" } },
          },
        })
      : null;
    if (!run) throw notFound("Run");
    const people = await tx.user.findMany({
      where: { id: { in: [run.principalId, ...run.approvals.flatMap((a) => (a.decidedById ? [a.decidedById] : []))] } },
      select: { id: true, name: true },
    });
    const nameOf = (id: string | null) => (id ? (people.find((p) => p.id === id)?.name ?? "Former member") : null);
    return {
      ...run,
      limits: definitionSchema.parse(run.version.definition).limits,
      principal: nameOf(run.principalId),
      approvals: run.approvals.map((a) => ({ ...a, decidedBy: nameOf(a.decidedById) })),
    };
  });
}
