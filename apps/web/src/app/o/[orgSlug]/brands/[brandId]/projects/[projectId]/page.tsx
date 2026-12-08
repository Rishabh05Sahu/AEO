import { getProject } from "@acknowleg/domain/opportunities";
import { can } from "@acknowleg/tenancy";
import type { Metadata, Route } from "next";
import Link from "next/link";
import { loadBrand } from "@/modules/brands/load-brand";
import { addCommentAction, addMetricAction, setProjectStatusAction } from "@/modules/planning/actions";
import { MetricForm } from "@/modules/planning/components/metric-form";
import { ResultsTable } from "@/modules/planning/components/results-table";
import { TaskList } from "@/modules/planning/components/task-list";
import { ActionButton } from "@/shared/components/action-button";
import { ActionForm } from "@/shared/components/action-form";
import { Badge } from "@/shared/components/ui/badge";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/shared/components/ui/card";
import { formatDateTime } from "@/shared/utilities/format";

export const metadata: Metadata = { title: "Project" };

export default async function ProjectPage({ params }: PageProps<"/o/[orgSlug]/brands/[brandId]/projects/[projectId]">) {
  const { orgSlug, brandId, projectId } = await params;
  const { ctx, brand } = await loadBrand(orgSlug, brandId);
  const data = await getProject(ctx, brand.id, projectId);
  const { project } = data;
  const canWrite = can(ctx, "project:write");
  const done = data.tasks.filter((t) => t.status === "done").length;
  const status = (next: "active" | "completed" | "archived") =>
    setProjectStatusAction.bind(null, orgSlug, brand.id, project.id, next);

  return (
    <div className="space-y-6">
      <Link href={`/o/${orgSlug}/brands/${brand.id}/projects` as Route} className="text-sm underline">
        Back to projects
      </Link>
      <Card>
        <CardHeader>
          <CardTitle className="flex flex-wrap items-center gap-2 text-base">
            {project.name} <Badge variant="outline">{project.status}</Badge>
          </CardTitle>
          <CardDescription>
            {project.objective || "No objective."} · Owner {project.owner ?? "none"}
            {project.dueDate ? ` · due ${project.dueDate.toISOString().slice(0, 10)}` : ""} · {done}/{data.tasks.length}{" "}
            tasks done
            {data.opportunities.length ? ` · from opportunity “${data.opportunities[0]!.title}”` : ""}
          </CardDescription>
          {canWrite ? (
            <CardAction className="flex gap-2">
              {project.status === "active" ? (
                <ActionButton size="sm" variant="outline" action={status("completed")}>
                  Complete
                </ActionButton>
              ) : (
                <ActionButton size="sm" variant="outline" action={status("active")}>
                  Reopen
                </ActionButton>
              )}
            </CardAction>
          ) : null}
        </CardHeader>
      </Card>
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Results</CardTitle>
            <CardDescription>
              Same metric definition and window at baseline and now, from stored answers.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <ResultsTable results={data.results} />
            {canWrite ? (
              <MetricForm
                action={addMetricAction.bind(null, orgSlug, brand.id, project.id)}
                prompts={data.prompts}
                competitors={data.competitors}
              />
            ) : null}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Tasks</CardTitle>
          </CardHeader>
          <CardContent>
            <TaskList orgSlug={orgSlug} brandId={brand.id} data={data} canWrite={canWrite} />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Comments</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            {data.comments.length ? (
              <ul className="space-y-2" aria-label="Comments">
                {data.comments.map((c) => (
                  <li key={c.id}>
                    <span className="font-medium">{c.author ?? "Former member"}</span>{" "}
                    <span className="text-xs text-muted-foreground">{formatDateTime(c.createdAt)}</span>
                    <p className="whitespace-pre-wrap">{c.body}</p>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-muted-foreground">No comments.</p>
            )}
            {canWrite ? (
              <ActionForm
                action={addCommentAction.bind(null, orgSlug, brand.id, project.id)}
                submitLabel="Comment"
                resetOnSuccess
              >
                <textarea
                  name="body"
                  rows={2}
                  required
                  maxLength={4000}
                  aria-label="Comment"
                  className="rounded-md border border-input p-2"
                />
              </ActionForm>
            ) : null}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Activity</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="space-y-1 text-sm" aria-label="Activity">
              {data.activity.map((a) => (
                <li key={a.id}>
                  <span className="text-muted-foreground">{formatDateTime(a.createdAt)}</span> {a.actor ?? "System"}{" "}
                  {a.action.replaceAll("_", " ")}
                  {a.detail ? `: ${a.detail}` : ""}
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
