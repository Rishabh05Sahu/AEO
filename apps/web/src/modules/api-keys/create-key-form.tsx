"use client";

import { useActionState } from "react";
import { SubmitButton } from "@/shared/components/submit-button";
import { Input } from "@/shared/components/ui/input";
import { IDLE_ACTION_STATE, type ActionState } from "@/shared/utilities/action-state";

const SCOPE_HELP: Record<string, string> = {
  "brand:read": "List brands and prompts",
  "visibility:read": "Visibility, runs and shopping results",
  "visibility:run": "Start monitoring runs (uses answer-engine calls)",
  "prompt:write": "Add tracked prompts",
  "revenue:read": "AI-attributed revenue",
  "job:read": "Job status",
  "export:read": "BI export (daily CSV; may go in a URL for Google Sheets)",
};

/** API-01: create a scoped key; the key is displayed once, in this form, after creation. */
export function CreateKeyForm({
  action,
  scopes,
}: {
  action: (prev: ActionState, form: FormData) => Promise<ActionState>;
  scopes: string[];
}) {
  const [state, formAction] = useActionState(action, IDLE_ACTION_STATE);
  return (
    <form action={formAction} className="max-w-2xl space-y-3">
      <label className="grid gap-1.5 text-sm font-medium">
        Name
        <Input name="name" required minLength={2} maxLength={80} placeholder="Reporting dashboard" />
      </label>
      <fieldset className="space-y-1 text-sm">
        <legend className="font-medium">Scopes (limited to what your own role allows)</legend>
        {scopes.map((s) => (
          <label key={s} className="flex items-center gap-2">
            <input type="checkbox" name="scope" value={s} defaultChecked={s.endsWith(":read")} />
            <code>{s}</code> <span className="text-muted-foreground">{SCOPE_HELP[s] ?? ""}</span>
          </label>
        ))}
      </fieldset>
      <label className="grid max-w-48 gap-1.5 text-sm font-medium">
        Expires after (days, optional)
        <Input name="expiresInDays" type="number" min={1} max={730} />
      </label>
      <SubmitButton>Create key</SubmitButton>
      {state.status === "error" ? (
        <p role="alert" className="text-sm text-red-600">
          {state.fieldErrors ? Object.values(state.fieldErrors).join("; ") : state.message}
        </p>
      ) : null}
      {state.status === "success" && state.value ? (
        <div role="status" className="space-y-1 rounded-md border border-emerald-500 p-3 text-sm">
          <p>{state.message}</p>
          <pre aria-label="New API key" className="overflow-x-auto rounded bg-muted p-2 text-xs select-all">
            {state.value}
          </pre>
        </div>
      ) : null}
    </form>
  );
}
