import { listProjects } from "@acknowleg/domain/opportunities";
import { can } from "@acknowleg/tenancy";
import type { Metadata, Route } from "next";
import Link from "next/link";
import { loadBrand } from "@/modules/brands/load-brand";
import { createProjectAction } from "@/modules/planning/actions";
import { ActionForm } from "@/shared/components/action-form";
import { Badge } from "@/shared/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/shared/components/ui/card";
import { Input } from "@/shared/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/shared/components/ui/table";

export const metadata: Metadata = { title: "Projects" };

export default async function ProjectsPage({ params }: PageProps<"/o/[orgSlug]/brands/[brandId]/projects">) {
  const { orgSlug, brandId } = await params;
  const { ctx, brand } = await loadBrand(orgSlug, brandId);
  const projects = await listProjects(ctx, brand.id);
  const basePath = `/o/${orgSlug}/brands/${brand.id}/projects`;

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Projects</CardTitle>
          <CardDescription>
            Work on opportunities with tasks, owners and deadlines. Tracked metrics compare a baseline measured when
            tracking started with the same metric now.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {projects.length ? (
            <Table aria-label="Projects">
              <TableHeader>
                <TableRow>
                  <TableHead>Project</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Tasks done</TableHead>
                  <TableHead>Due</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {projects.map((p) => (
                  <TableRow key={p.id}>
                    <TableCell className="max-w-md whitespace-normal">
                      <Link
                        href={`${basePath}/${p.id}` as Route}
                        className="font-medium underline-offset-4 hover:underline"
                      >
                        {p.name}
                      </Link>
                    </TableCell>
                    <TableCell>
                      <Badge variant={p.status === "active" ? "default" : "outline"}>{p.status}</Badge>
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {p.done}/{p.tasks}
                    </TableCell>
                    <TableCell className="text-sm">{p.dueDate ? p.dueDate.toISOString().slice(0, 10) : "—"}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          ) : (
            <p className="text-sm text-muted-foreground">No projects yet. Create one here or from an opportunity.</p>
          )}
        </CardContent>
      </Card>
      {can(ctx, "project:write") ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">New project</CardTitle>
          </CardHeader>
          <CardContent>
            <ActionForm action={createProjectAction.bind(null, orgSlug, brand.id)} submitLabel="Create project">
              <div className="grid gap-3 md:grid-cols-[2fr_1fr]">
                <label className="grid gap-1.5 text-sm font-medium">
                  Name
                  <Input name="name" required minLength={3} maxLength={150} />
                </label>
                <label className="grid gap-1.5 text-sm font-medium">
                  Due date (optional)
                  <Input name="dueDate" type="date" />
                </label>
              </div>
              <label className="grid gap-1.5 text-sm font-medium">
                Objective
                <textarea
                  name="objective"
                  rows={2}
                  maxLength={1000}
                  className="rounded-md border border-input p-2 text-sm font-normal"
                />
              </label>
            </ActionForm>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
