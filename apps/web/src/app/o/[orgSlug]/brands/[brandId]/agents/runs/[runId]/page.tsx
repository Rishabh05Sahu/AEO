import { getRun } from "@acknowleg/domain/workflows";
import { can } from "@acknowleg/tenancy";
import type { Metadata, Route } from "next";
import Link from "next/link";
import { loadBrand } from "@/modules/brands/load-brand";
import { controlRunAction, decideApprovalAction } from "@/modules/agents/actions";
import { ActionButton } from "@/shared/components/action-button";
import { ActionForm } from "@/shared/components/action-form";
import { AutoRefresh } from "@/shared/components/auto-refresh";
import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/shared/components/ui/card";
import { formatDateTime } from "@/shared/utilities/format";

export const metadata: Metadata = { title: "Run" };

const ACTIVE = new Set(["queued", "running"]);

export default async function RunPage({ params }: PageProps<"/o/[orgSlug]/brands/[brandId]/agents/runs/[runId]">) {
  const { orgSlug, brandId, runId } = await params;
  const { ctx, brand } = await loadBrand(orgSlug, brandId);
  const run = await getRun(ctx, brand.id, runId);
  const control = (action: "pause" | "resume" | "cancel" | "retry") =>
    controlRunAction.bind(null, orgSlug, brand.id, run.id, action);
  const pending = run.approvals.find((a) => a.status === "pending");
  const canRun = can(ctx, "agent:run");

  return (
    <div className="space-y-6">
      {ACTIVE.has(run.status) ? <AutoRefresh /> : null}
      <Link href={`/o/${orgSlug}/brands/${brand.id}/agents/${run.workflow.id}` as Route} className="text-sm underline">
        {run.workflow.name}
      </Link>
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            Run of version {run.version.number} <Badge variant="outline">{run.status}</Badge>
          </CardTitle>
          <CardDescription>
            {run.trigger} · acts as {run.principal ?? "a former member"} · started {formatDateTime(run.createdAt)} ·{" "}
            {run.stepsUsed}/{run.limits.maxSteps} steps · {run.modelCallsUsed}/{run.limits.maxModelCalls} AI calls ·{" "}
            {Math.round(run.activeMs / 1000)}s of {run.limits.maxMinutes} min
            {run.errorMessage ? ` · ${run.errorMessage}` : ""}
          </CardDescription>
          {canRun ? (
            <CardAction className="flex flex-wrap gap-2">
              {ACTIVE.has(run.status) ? (
                <ActionButton size="sm" variant="outline" action={control("pause")}>
                  Pause
                </ActionButton>
              ) : null}
              {run.status === "paused" ? (
                <ActionButton size="sm" action={control("resume")}>
                  Resume
                </ActionButton>
              ) : null}
              {run.status === "failed" ? (
                <ActionButton size="sm" action={control("retry")}>
                  Retry failed step
                </ActionButton>
              ) : null}
              {["queued", "running", "paused", "waiting_approval"].includes(run.status) ? (
                <ActionButton size="sm" variant="outline" action={control("cancel")}>
                  Cancel
                </ActionButton>
              ) : null}
            </CardAction>
          ) : null}
        </CardHeader>
      </Card>
      {pending ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Approval needed: {pending.title}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <p className="whitespace-pre-wrap">{pending.summary}</p>
            {can(ctx, "agent:approve") ? (
              <ActionForm
                action={decideApprovalAction.bind(null, orgSlug, brand.id, pending.id)}
                submitLabel="Approve"
                submitName="decision"
                submitValue="approved"
                extraButtons={
                  <Button type="submit" name="decision" value="rejected" variant="outline">
                    Reject
                  </Button>
                }
              >
                <textarea
                  name="comment"
                  rows={2}
                  maxLength={1000}
                  aria-label="Comment"
                  placeholder="Comment (optional)"
                  className="rounded-md border border-input p-2"
                />
              </ActionForm>
            ) : (
              <p className="text-muted-foreground">An admin or owner (not the run&apos;s principal) must approve.</p>
            )}
          </CardContent>
        </Card>
      ) : null}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Steps</CardTitle>
        </CardHeader>
        <CardContent>
          <ol className="space-y-2 text-sm" aria-label="Steps">
            {run.steps.map((s) => (
              <li key={s.id} className="rounded-md border p-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs">{s.nodeId}</span>
                  <span className="text-muted-foreground">{s.nodeType.replaceAll("_", " ")}</span>
                  <Badge variant={s.status === "failed" ? "destructive" : "outline"}>{s.status}</Badge>
                  {s.attempt > 1 ? <span className="text-xs">attempt {s.attempt}</span> : null}
                  <span className="text-xs text-muted-foreground">
                    {s.finishedAt ? `${s.finishedAt.getTime() - s.startedAt.getTime()} ms` : "…"}
                    {s.modelCalls ? ` · ${s.modelCalls} AI call` : ""}
                  </span>
                </div>
                {s.errorMessage ? <p className="text-red-600">{s.errorMessage}</p> : null}
                <details className="mt-1">
                  <summary className="cursor-pointer text-xs text-muted-foreground">Input and output</summary>
                  <pre className="mt-1 max-h-64 overflow-auto rounded bg-muted p-2 text-xs">
                    {JSON.stringify({ input: s.input, output: s.output }, null, 2)}
                  </pre>
                </details>
              </li>
            ))}
          </ol>
        </CardContent>
      </Card>
    </div>
  );
}
