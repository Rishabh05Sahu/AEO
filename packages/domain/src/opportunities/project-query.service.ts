import { withTenant } from "@acknowleg/db";
import { assertPermission, type TenantContext } from "@acknowleg/tenancy";
import { requireBrand } from "../brands/brand.service";
import { measureResults } from "./metric.service";
import { requireProject } from "./project.service";

/** AGT-23: projects with task progress. */
export async function listProjects(ctx: TenantContext, brandId: string) {
  assertPermission(ctx, "brand:read");
  return withTenant(ctx.organizationId, async (tx) => {
    await requireBrand(tx, ctx, brandId);
    const projects = await tx.project.findMany({
      where: { brandId },
      orderBy: [{ status: "asc" }, { updatedAt: "desc" }],
      include: { tasks: { select: { status: true } } },
      take: 200,
    });
    return projects.map(({ tasks, ...p }) => ({
      ...p,
      tasks: tasks.length,
      done: tasks.filter((t) => t.status === "done").length,
    }));
  });
}

/** A project with tasks, results (baseline vs now), comments, activity and the people involved. */
export async function getProject(ctx: TenantContext, brandId: string, projectId: string) {
  assertPermission(ctx, "brand:read");
  return withTenant(ctx.organizationId, async (tx) => {
    await requireBrand(tx, ctx, brandId);
    const project = await requireProject(tx, brandId, projectId);
    const [tasks, metrics, comments, activity, opportunities, members, prompts, competitors] = await Promise.all([
      tx.projectTask.findMany({ where: { projectId }, orderBy: { createdAt: "asc" } }),
      tx.projectMetric.findMany({ where: { projectId }, orderBy: { createdAt: "asc" } }),
      tx.projectComment.findMany({ where: { projectId }, orderBy: { createdAt: "asc" }, take: 200 }),
      tx.projectActivity.findMany({ where: { projectId }, orderBy: { createdAt: "desc" }, take: 50 }),
      tx.opportunity.findMany({ where: { projectId }, select: { id: true, title: true, type: true } }),
      tx.membership.findMany({
        where: { organizationId: ctx.organizationId },
        select: { userId: true, user: { select: { name: true } } },
      }),
      tx.prompt.findMany({ where: { brandId }, select: { id: true, text: true }, orderBy: { createdAt: "asc" } }),
      tx.competitor.findMany({ where: { brandId }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    ]);
    const people = members.map((m) => ({ id: m.userId, name: m.user.name }));
    const nameOf = (id: string | null) => (id ? (people.find((p) => p.id === id)?.name ?? "Former member") : null);
    return {
      project: { ...project, owner: nameOf(project.ownerId) },
      tasks: tasks.map((t) => ({ ...t, assignee: nameOf(t.assigneeId) })),
      results: await measureResults(tx, brandId, metrics),
      comments: comments.map((c) => ({ ...c, author: nameOf(c.authorId) })),
      activity: activity.map((a) => ({ ...a, actor: nameOf(a.actorId) })),
      opportunities,
      people,
      prompts,
      competitors,
    };
  });
}
