"use client";

import { useActionState, useEffect, useId } from "react";
import { toast } from "sonner";
import { SubmitButton } from "@/shared/components/submit-button";
import { IDLE_ACTION_STATE, type ActionState } from "@/shared/utilities/action-state";

interface SelectFormProps {
  action: (prev: ActionState, form: FormData) => Promise<ActionState>;
  /** Form field name submitted with the chosen value. */
  name: string;
  label: string;
  /** Hide the label visually (it stays available to screen readers). */
  hideLabel?: boolean;
  options: { value: string; label: string }[];
  defaultValue: string;
  submitLabel: string;
}

/** A labelled select with a submit button; reports the action's result as a toast. */
export function SelectForm({ action, name, label, hideLabel, options, defaultValue, submitLabel }: SelectFormProps) {
  const id = useId();
  const [state, formAction] = useActionState(action, IDLE_ACTION_STATE);
  useEffect(() => {
    if (state.status === "error") toast.error(state.message);
    if (state.status === "success") toast.success(state.message);
  }, [state]);

  return (
    <form action={formAction} className="flex items-center gap-2">
      <label htmlFor={id} className={hideLabel ? "sr-only" : "text-sm text-muted-foreground"}>
        {label}
      </label>
      <select
        id={id}
        name={name}
        defaultValue={defaultValue}
        className="h-8 max-w-56 rounded-md border border-input bg-transparent px-2 text-sm"
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      <SubmitButton size="sm" variant="outline">
        {submitLabel}
      </SubmitButton>
    </form>
  );
}
