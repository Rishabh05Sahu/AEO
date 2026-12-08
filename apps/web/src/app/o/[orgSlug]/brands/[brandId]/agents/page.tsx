import { listWorkflows } from "@acknowleg/domain/workflows";
import { can } from "@acknowleg/tenancy";
import type { Metadata, Route } from "next";
import Link from "next/link";
import { loadBrand } from "@/modules/brands/load-brand";
import { createWorkflowAction } from "@/modules/agents/actions";
import { ActionForm } from "@/shared/components/action-form";
import { Badge } from "@/shared/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/shared/components/ui/card";
import { Input } from "@/shared/components/ui/input";
import { formatDateTime } from "@/shared/utilities/format";

export const metadata: Metadata = { title: "Agents" };

export default async function AgentsPage({ params }: PageProps<"/o/[orgSlug]/brands/[brandId]/agents">) {
  const { orgSlug, brandId } = await params;
  const { ctx, brand } = await loadBrand(orgSlug, brandId);
  const { workflows, approvals, templates } = await listWorkflows(ctx, brand.id);
  const base = `/o/${orgSlug}/brands/${brand.id}/agents`;

  return (
    <div className="space-y-6">
      {approvals.length ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Waiting for approval ({approvals.length})</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="divide-y rounded-lg border text-sm" aria-label="Pending approvals">
              {approvals.map((a) => (
                <li key={a.id} className="flex flex-wrap justify-between gap-2 p-2">
                  <Link href={`${base}/runs/${a.run.id}` as Route} className="underline">
                    {a.run.workflow.name}: {a.title}
                  </Link>
                  <span className="text-xs text-muted-foreground">{formatDateTime(a.createdAt)}</span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      ) : null}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Workflows</CardTitle>
          <CardDescription>
            Automations built from allowlisted steps: read your data, find opportunities, summarize with the AI model,
            check conditions, wait for approval, create projects, notify the team, publish approved content. Each run
            acts as a member with their current permissions, has step, model-call and time limits, and records every
            step. Publishing always needs an approval step first.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {workflows.length ? (
            <ul className="divide-y rounded-lg border text-sm" aria-label="Workflows">
              {workflows.map((w) => (
                <li key={w.id} className="flex flex-wrap items-center justify-between gap-2 p-2">
                  <Link href={`${base}/${w.id}` as Route} className="font-medium underline-offset-4 hover:underline">
                    {w.name}
                  </Link>
                  <span className="flex items-center gap-2 text-xs text-muted-foreground">
                    {w.status !== "active" ? <Badge variant="outline">{w.status}</Badge> : null}
                    {w.schedule ? `Runs ${w.schedule}` : "Manual"}
                    {w.runs[0] ? ` · last run ${w.runs[0].status}` : ""}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">No workflows yet.</p>
          )}
        </CardContent>
      </Card>
      {can(ctx, "agent:write") ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">New workflow</CardTitle>
            <CardDescription>Start from a template; edit its steps afterwards.</CardDescription>
          </CardHeader>
          <CardContent>
            <ActionForm action={createWorkflowAction.bind(null, orgSlug, brand.id)} submitLabel="Create workflow">
              <div className="grid gap-3 md:grid-cols-2">
                <label className="grid gap-1.5 text-sm font-medium">
                  Name
                  <Input name="name" required minLength={3} maxLength={120} />
                </label>
                <label className="grid gap-1.5 text-sm font-medium">
                  Template
                  <select
                    name="template"
                    className="h-9 rounded-md border border-input bg-transparent px-2 text-sm font-normal"
                  >
                    {templates.map((t) => (
                      <option key={t.key} value={t.key}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <ul className="space-y-1 text-xs text-muted-foreground">
                {templates.map((t) => (
                  <li key={t.key}>
                    <span className="font-medium">{t.name}:</span> {t.description}
                  </li>
                ))}
              </ul>
            </ActionForm>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
