"use client";

import { useActionState, useEffect, useId } from "react";
import { toast } from "sonner";
import { SubmitButton } from "@/shared/components/submit-button";
import { IDLE_ACTION_STATE, type ActionState } from "@/shared/utilities/action-state";

interface ScheduleFormProps {
  action: (prev: ActionState, form: FormData) => Promise<ActionState>;
  frequency: "off" | "daily" | "weekly";
  /** Visible label, e.g. "Automatic monitoring". */
  label: string;
}

/** Off / daily / weekly selector for a recurring brand job. */
export function ScheduleForm({ action, frequency, label }: ScheduleFormProps) {
  const id = useId();
  const [state, formAction] = useActionState(action, IDLE_ACTION_STATE);
  useEffect(() => {
    if (state.status === "error") toast.error(state.message);
    if (state.status === "success") toast.success(state.message);
  }, [state]);

  return (
    <form action={formAction} className="flex items-center gap-2">
      <label htmlFor={id} className="text-sm text-muted-foreground">
        {label}
      </label>
      <select
        id={id}
        name="frequency"
        defaultValue={frequency}
        className="h-9 rounded-md border border-input bg-transparent px-2 text-sm"
      >
        <option value="off">Off</option>
        <option value="daily">Daily</option>
        <option value="weekly">Weekly</option>
      </select>
      <SubmitButton size="sm" variant="outline">
        Save
      </SubmitButton>
    </form>
  );
}
