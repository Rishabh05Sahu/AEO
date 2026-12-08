import { getWorkflow } from "@acknowleg/domain/workflows";
import { can } from "@acknowleg/tenancy";
import type { Metadata, Route } from "next";
import Link from "next/link";
import { loadBrand } from "@/modules/brands/load-brand";
import { runNowAction, saveVersionAction, scheduleAction, workflowStatusAction } from "@/modules/agents/actions";
import { FlowView } from "@/modules/agents/components/flow-view";
import { ActionButton } from "@/shared/components/action-button";
import { ActionForm } from "@/shared/components/action-form";
import { Badge } from "@/shared/components/ui/badge";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/shared/components/ui/card";
import { formatDateTime } from "@/shared/utilities/format";

export const metadata: Metadata = { title: "Workflow" };

export default async function WorkflowPage({ params }: PageProps<"/o/[orgSlug]/brands/[brandId]/agents/[workflowId]">) {
  const { orgSlug, brandId, workflowId } = await params;
  const { ctx, brand } = await loadBrand(orgSlug, brandId);
  const { workflow, current, versions, runs } = await getWorkflow(ctx, brand.id, workflowId);
  const base = `/o/${orgSlug}/brands/${brand.id}/agents`;
  const status = (next: "active" | "paused" | "archived") =>
    workflowStatusAction.bind(null, orgSlug, brand.id, workflow.id, next);

  return (
    <div className="space-y-6">
      <Link href={base as Route} className="text-sm underline">
        All workflows
      </Link>
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            {workflow.name} <Badge variant="outline">{workflow.status}</Badge>
          </CardTitle>
          <CardDescription>
            Version {current.number}
            {workflow.schedule
              ? ` · runs ${workflow.schedule}, next ${workflow.nextRunAt ? formatDateTime(workflow.nextRunAt) : "—"}`
              : " · manual"}
          </CardDescription>
          <CardAction className="flex gap-2">
            {can(ctx, "agent:run") && workflow.status === "active" ? (
              <ActionButton size="sm" action={runNowAction.bind(null, orgSlug, brand.id, workflow.id)}>
                Run now
              </ActionButton>
            ) : null}
            {can(ctx, "agent:write") ? (
              <ActionButton
                size="sm"
                variant="outline"
                action={status(workflow.status === "active" ? "paused" : "active")}
              >
                {workflow.status === "active" ? "Pause" : "Activate"}
              </ActionButton>
            ) : null}
          </CardAction>
        </CardHeader>
        <CardContent className="space-y-4">
          <FlowView definition={current.definition} />
          {can(ctx, "agent:run") ? (
            <ActionForm
              action={scheduleAction.bind(null, orgSlug, brand.id, workflow.id)}
              submitLabel="Save schedule"
              className="max-w-sm"
            >
              <label className="grid gap-1.5 text-sm font-medium">
                Schedule (scheduled runs act as you)
                <select
                  name="schedule"
                  defaultValue={workflow.schedule ?? "off"}
                  className="h-9 rounded-md border border-input bg-transparent px-2 text-sm font-normal"
                >
                  <option value="off">Manual only</option>
                  <option value="daily">Daily</option>
                  <option value="weekly">Weekly</option>
                </select>
              </label>
            </ActionForm>
          ) : null}
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Runs</CardTitle>
        </CardHeader>
        <CardContent>
          {runs.length ? (
            <ul className="divide-y rounded-lg border text-sm" aria-label="Runs">
              {runs.map((r) => (
                <li key={r.id} className="flex flex-wrap justify-between gap-2 p-2">
                  <Link href={`${base}/runs/${r.id}` as Route} className="underline">
                    {formatDateTime(r.createdAt)} · {r.trigger}
                  </Link>
                  <Badge variant={r.status === "failed" || r.status === "limit_reached" ? "destructive" : "outline"}>
                    {r.status}
                  </Badge>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">No runs yet.</p>
          )}
        </CardContent>
      </Card>
      {can(ctx, "agent:write") ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Edit steps (JSON)</CardTitle>
            <CardDescription>
              Saving creates version {(versions[0]?.number ?? 0) + 1}; runs in progress keep their version. Unknown
              tools, missing steps, loops and publishing without an approval step are rejected.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ActionForm
              action={saveVersionAction.bind(null, orgSlug, brand.id, workflow.id)}
              submitLabel="Save new version"
            >
              <textarea
                name="definition"
                aria-label="Workflow definition"
                defaultValue={JSON.stringify(current.definition, null, 2)}
                rows={20}
                className="rounded-md border border-input bg-transparent p-3 font-mono text-xs"
              />
            </ActionForm>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
