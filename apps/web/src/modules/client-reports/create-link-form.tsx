"use client";

import { useActionState } from "react";
import { SubmitButton } from "@/shared/components/submit-button";
import { Input } from "@/shared/components/ui/input";
import { IDLE_ACTION_STATE, type ActionState } from "@/shared/utilities/action-state";

/** A17: create a client report link; the address is shown once, here, after creation. */
export function CreateReportLinkForm({
  action,
  canShareRevenue,
}: {
  action: (prev: ActionState, form: FormData) => Promise<ActionState>;
  canShareRevenue: boolean;
}) {
  const [state, formAction] = useActionState(action, IDLE_ACTION_STATE);
  return (
    <form action={formAction} className="max-w-2xl space-y-3">
      <label className="grid gap-1.5 text-sm font-medium">
        Who is it for
        <Input name="name" required minLength={2} maxLength={80} placeholder="Snitch marketing team" />
      </label>
      {canShareRevenue ? (
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="includeRevenue" />
          Include visits, leads, orders and revenue from AI assistants
        </label>
      ) : null}
      <label className="grid max-w-48 gap-1.5 text-sm font-medium">
        Expires after (days, optional)
        <Input name="expiresInDays" type="number" min={1} max={365} />
      </label>
      <SubmitButton>Create link</SubmitButton>
      {state.status === "error" ? (
        <p role="alert" className="text-sm text-red-600">
          {state.fieldErrors ? Object.values(state.fieldErrors).join("; ") : state.message}
        </p>
      ) : null}
      {state.status === "success" && state.value ? (
        <div role="status" className="space-y-1 rounded-md border border-emerald-500 p-3 text-sm">
          <p>{state.message}</p>
          <pre aria-label="New report link" className="overflow-x-auto rounded bg-muted p-2 text-xs select-all">
            {state.value}
          </pre>
        </div>
      ) : null}
    </form>
  );
}
