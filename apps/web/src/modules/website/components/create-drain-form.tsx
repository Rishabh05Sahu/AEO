"use client";

import { useActionState } from "react";
import { SubmitButton } from "@/shared/components/submit-button";
import { Input } from "@/shared/components/ui/input";
import { IDLE_ACTION_STATE, type ActionState } from "@/shared/utilities/action-state";

/** A8: create a log drain; the secret URL is shown once, here. */
export function CreateDrainForm({ action }: { action: (prev: ActionState, form: FormData) => Promise<ActionState> }) {
  const [state, formAction] = useActionState(action, IDLE_ACTION_STATE);
  return (
    <form action={formAction} className="max-w-2xl space-y-3">
      <label className="grid gap-1.5 text-sm font-medium">
        Name
        <Input name="name" required minLength={2} maxLength={80} placeholder="Vercel production" />
      </label>
      <label className="grid gap-1.5 text-sm font-medium">
        Vercel verification value (only for Vercel, if it shows one)
        <Input name="verifyCode" maxLength={200} autoComplete="off" />
      </label>
      <SubmitButton>Create drain URL</SubmitButton>
      {state.status === "error" ? (
        <p role="alert" className="text-sm text-red-600">
          {state.fieldErrors ? Object.values(state.fieldErrors).join("; ") : state.message}
        </p>
      ) : null}
      {state.status === "success" && state.value ? (
        <div role="status" className="space-y-1 rounded-md border border-emerald-500 p-3 text-sm">
          <p>{state.message}</p>
          <pre aria-label="New drain URL" className="overflow-x-auto rounded bg-muted p-2 text-xs select-all">
            {state.value}
          </pre>
        </div>
      ) : null}
    </form>
  );
}
