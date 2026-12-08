"use client";

import { useActionState, useEffect, useId } from "react";
import { toast } from "sonner";
import { SubmitButton } from "@/shared/components/submit-button";
import { Input } from "@/shared/components/ui/input";
import { IDLE_ACTION_STATE, type ActionState } from "@/shared/utilities/action-state";

interface InlineTextFormProps {
  action: (prev: ActionState, form: FormData) => Promise<ActionState>;
  name: string;
  label: string;
  defaultValue: string;
  maxLength: number;
  submitLabel: string;
}

/** A single text field with a submit button and a screen-reader label; result shown as a toast. */
export function InlineTextForm({ action, name, label, defaultValue, maxLength, submitLabel }: InlineTextFormProps) {
  const id = useId();
  const [state, formAction] = useActionState(action, IDLE_ACTION_STATE);
  useEffect(() => {
    if (state.status === "error") toast.error(state.message);
    if (state.status === "success") toast.success(state.message);
  }, [state]);

  return (
    <form action={formAction} className="flex items-center gap-2">
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <Input id={id} name={name} defaultValue={defaultValue} maxLength={maxLength} required className="h-8 w-56" />
      <SubmitButton size="sm" variant="outline">
        {submitLabel}
      </SubmitButton>
    </form>
  );
}
