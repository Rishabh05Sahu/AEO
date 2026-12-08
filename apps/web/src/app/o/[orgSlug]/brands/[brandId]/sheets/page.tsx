import { listSheets } from "@acknowleg/domain/sheets";
import { can } from "@acknowleg/tenancy";
import type { Metadata, Route } from "next";
import Link from "next/link";
import { loadBrand } from "@/modules/brands/load-brand";
import { createSheetAction } from "@/modules/sheets/actions";
import { ActionForm } from "@/shared/components/action-form";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/shared/components/ui/card";
import { Input } from "@/shared/components/ui/input";
import { formatDateTime } from "@/shared/utilities/format";

export const metadata: Metadata = { title: "Sheets" };

export default async function SheetsPage({ params }: PageProps<"/o/[orgSlug]/brands/[brandId]/sheets">) {
  const { orgSlug, brandId } = await params;
  const { ctx, brand } = await loadBrand(orgSlug, brandId);
  const { sheets, templates } = await listSheets(ctx, brand.id);

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Sheets</CardTitle>
          <CardDescription>
            Tables of your own rows with AI columns computed per row (one AI call per row, with a cost estimate before
            each run). Failed rows are isolated, re-runs only touch new, changed or failed rows, and runs stop at your
            monthly AI budget.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {sheets.length ? (
            <ul className="divide-y rounded-lg border text-sm" aria-label="Sheets">
              {sheets.map((s) => (
                <li key={s.id} className="flex flex-wrap justify-between gap-2 p-2">
                  <Link
                    href={`/o/${orgSlug}/brands/${brand.id}/sheets/${s.id}` as Route}
                    className="font-medium underline-offset-4 hover:underline"
                  >
                    {s.name}
                  </Link>
                  <span className="text-xs text-muted-foreground">
                    {s._count.rows} rows · {formatDateTime(s.updatedAt)}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">No sheets yet.</p>
          )}
        </CardContent>
      </Card>
      {can(ctx, "sheet:write") ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">New sheet</CardTitle>
          </CardHeader>
          <CardContent>
            <ActionForm action={createSheetAction.bind(null, orgSlug, brand.id)} submitLabel="Create sheet">
              <div className="grid gap-3 md:grid-cols-2">
                <label className="grid gap-1.5 text-sm font-medium">
                  Name
                  <Input name="name" required minLength={3} maxLength={100} />
                </label>
                <label className="grid gap-1.5 text-sm font-medium">
                  Template
                  <select
                    name="template"
                    className="h-9 rounded-md border border-input bg-transparent px-2 text-sm font-normal"
                  >
                    <option value="">Blank (one “Item” column)</option>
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
