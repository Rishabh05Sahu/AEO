import { listSkills, MAX_SKILL_CHARS, SKILL_KINDS } from "@acknowleg/domain/skills";
import { can } from "@acknowleg/tenancy";
import type { Metadata } from "next";
import {
  archiveSkillAction,
  copyLibrarySkillAction,
  createSkillAction,
  saveSkillVersionAction,
} from "@/modules/skills/actions";
import { requireTenant } from "@/server/tenant";
import { ActionButton } from "@/shared/components/action-button";
import { ActionForm } from "@/shared/components/action-form";
import { PageHeader } from "@/shared/components/page-header";
import { Badge } from "@/shared/components/ui/badge";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/shared/components/ui/card";
import { Input } from "@/shared/components/ui/input";
import { formatDateTime } from "@/shared/utilities/format";

export const metadata: Metadata = { title: "Skills" };

const label = (kind: string) => kind.replaceAll("_", " ");
const box = "rounded-md border border-input bg-transparent p-2 text-sm font-normal";

export default async function SkillsPage({ params }: PageProps<"/o/[orgSlug]/skills">) {
  const { orgSlug } = await params;
  const ctx = await requireTenant(orgSlug);
  const { skills, library } = await listSkills(ctx);
  const canWrite = can(ctx, "skill:write");

  return (
    <div className="space-y-6">
      <PageHeader
        title="Skills"
        description="Your organization's instructions (writing guidelines, standards, procedures) that AI columns use. Each edit is a new version; every computed cell records the version it used."
      />
      {skills.map((skill) => {
        const current = skill.versions.find((v) => v.id === skill.currentVersionId) ?? skill.versions[0];
        return (
          <Card key={skill.id}>
            <CardHeader>
              <CardTitle className="flex flex-wrap items-center gap-2 text-base">
                {skill.name} <Badge variant="outline">{label(skill.kind)}</Badge>
                {skill.archived ? <Badge variant="secondary">archived</Badge> : null}
              </CardTitle>
              <CardDescription>
                Version {current?.number} · {current ? formatDateTime(current.createdAt) : ""}
              </CardDescription>
              {canWrite && !skill.archived ? (
                <CardAction>
                  <ActionButton size="sm" variant="outline" action={archiveSkillAction.bind(null, orgSlug, skill.id)}>
                    Archive
                  </ActionButton>
                </CardAction>
              ) : null}
            </CardHeader>
            <CardContent>
              {canWrite ? (
                <ActionForm
                  action={saveSkillVersionAction.bind(null, orgSlug, skill.id)}
                  submitLabel="Save new version"
                >
                  <textarea
                    name="body"
                    aria-label={`${skill.name} text`}
                    defaultValue={current?.body}
                    rows={6}
                    maxLength={MAX_SKILL_CHARS}
                    className={box}
                  />
                </ActionForm>
              ) : (
                <p className="text-sm whitespace-pre-wrap">{current?.body}</p>
              )}
            </CardContent>
          </Card>
        );
      })}
      {canWrite ? (
        <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">New skill</CardTitle>
            </CardHeader>
            <CardContent>
              <ActionForm action={createSkillAction.bind(null, orgSlug)} submitLabel="Create skill" resetOnSuccess>
                <label className="grid gap-1.5 text-sm font-medium">
                  Name
                  <Input name="name" required minLength={3} maxLength={100} />
                </label>
                <label className="grid gap-1.5 text-sm font-medium">
                  Kind
                  <select name="kind" className={`h-9 ${box}`}>
                    {SKILL_KINDS.map((k) => (
                      <option key={k} value={k}>
                        {label(k)}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="grid gap-1.5 text-sm font-medium">
                  Instructions
                  <textarea name="body" rows={6} required minLength={10} maxLength={MAX_SKILL_CHARS} className={box} />
                </label>
              </ActionForm>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Platform library</CardTitle>
              <CardDescription>Add an editable copy to your organization.</CardDescription>
            </CardHeader>
            <CardContent>
              <ul className="space-y-2 text-sm" aria-label="Skill library">
                {library.map((item) => (
                  <li key={item.key} className="flex items-center justify-between gap-2">
                    <span>
                      {item.name} <span className="text-xs text-muted-foreground">({label(item.kind)})</span>
                    </span>
                    <ActionButton
                      size="sm"
                      variant="outline"
                      action={copyLibrarySkillAction.bind(null, orgSlug, item.key)}
                    >
                      Add
                    </ActionButton>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        </div>
      ) : null}
    </div>
  );
}
