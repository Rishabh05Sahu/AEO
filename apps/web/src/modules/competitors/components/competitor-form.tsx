"use client";

import { useActionState, useEffect, useRef } from "react";
import { toast } from "sonner";
import { FormField } from "@/shared/components/form-field";
import { FormMessage } from "@/shared/components/form-message";
import { SubmitButton } from "@/shared/components/submit-button";
import { IDLE_ACTION_STATE, type ActionState } from "@/shared/utilities/action-state";

type Action = (prev: ActionState, form: FormData) => Promise<ActionState>;

export function CompetitorForm({ action }: { action: Action }) {
  const [state, formAction] = useActionState(action, IDLE_ACTION_STATE);
  const formRef = useRef<HTMLFormElement>(null);
  const fieldErrors = state.status === "error" ? state.fieldErrors : undefined;

  useEffect(() => {
    if (state.status !== "success") return;
    toast.success(state.message);
    formRef.current?.reset();
  }, [state]);

  return (
    <form ref={formRef} action={formAction} className="grid gap-4 rounded-lg border p-4">
      <FormMessage state={state} />
      <div className="grid gap-4 md:grid-cols-3">
        <FormField name="name" label="Competitor name" placeholder="Rival" error={fieldErrors?.name} required />
        <FormField name="domain" label="Domain (optional)" placeholder="rival.com" error={fieldErrors?.domain} />
        <FormField
          name="aliases"
          label="Alternative names (optional)"
          placeholder="Rival Insights"
          error={fieldErrors?.aliases}
        />
      </div>
      <SubmitButton className="justify-self-start">Add competitor</SubmitButton>
    </form>
  );
}
