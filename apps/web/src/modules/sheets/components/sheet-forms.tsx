import type { getSheet } from "@acknowleg/domain/sheets";
import { addColumnAction, importRowsAction } from "@/modules/sheets/actions";
import { ActionForm } from "@/shared/components/action-form";
import { Input } from "@/shared/components/ui/input";

type Sheet = Awaited<ReturnType<typeof getSheet>>;
const box = "rounded-md border border-input bg-transparent p-2 text-sm font-normal";

export function SheetForms({ orgSlug, brandId, sheet }: { orgSlug: string; brandId: string; sheet: Sheet }) {
  const id = sheet.sheet.id;
  const inputs = sheet.columns.filter((c) => c.kind === "input");
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <ActionForm
        action={importRowsAction.bind(null, orgSlug, brandId, id)}
        submitLabel="Add rows"
        resetOnSuccess
        className="rounded-lg border p-3"
      >
        <label className="grid gap-1.5 text-sm font-medium">
          Paste rows (CSV or tab-separated, first line = column names: {inputs.map((c) => c.name).join(", ")})
          <textarea
            name="rows"
            rows={6}
            required
            className={`font-mono ${box}`}
            placeholder={`${inputs.map((c) => c.name).join(",")}\n…`}
          />
        </label>
      </ActionForm>
      <div className="space-y-4">
        <ActionForm
          action={addColumnAction.bind(null, orgSlug, brandId, id)}
          submitLabel="Add AI column"
          resetOnSuccess
          className="rounded-lg border p-3"
        >
          <input type="hidden" name="kind" value="ai" />
          <label className="grid gap-1.5 text-sm font-medium">
            AI column name
            <Input name="name" required maxLength={60} />
          </label>
          <label className="grid gap-1.5 text-sm font-medium">
            Instruction (per row)
            <textarea name="instruction" rows={2} required minLength={5} maxLength={1000} className={box} />
          </label>
          <fieldset className="text-sm">
            <legend className="font-medium">Uses columns</legend>
            {sheet.columns.map((c) => (
              <label key={c.id} className="mr-3 inline-flex items-center gap-1">
                <input type="checkbox" name="inputKeys" value={c.key} defaultChecked={c.kind === "input"} /> {c.name}
              </label>
            ))}
          </fieldset>
          <label className="grid gap-1.5 text-sm font-medium">
            Skill (optional)
            <select name="skillId" defaultValue="" className={`h-9 ${box}`}>
              <option value="">None</option>
              {sheet.skills.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
        </ActionForm>
        <ActionForm
          action={addColumnAction.bind(null, orgSlug, brandId, id)}
          submitLabel="Add input column"
          resetOnSuccess
          className="rounded-lg border p-3"
        >
          <input type="hidden" name="kind" value="input" />
          <label className="grid gap-1.5 text-sm font-medium">
            Input column name
            <Input name="name" required maxLength={60} />
          </label>
        </ActionForm>
      </div>
    </div>
  );
}
