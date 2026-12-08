"use client";

import { useActionState, useEffect } from "react";
import { toast } from "sonner";
import { FormMessage } from "@/shared/components/form-message";
import { SubmitButton } from "@/shared/components/submit-button";
import { IDLE_ACTION_STATE, type ActionState } from "@/shared/utilities/action-state";

interface Option {
  value: string;
  label: string;
  enabled: boolean;
}

interface AlertPreferencesFormProps {
  action: (prev: ActionState, form: FormData) => Promise<ActionState>;
  kinds: Option[];
  brands: Option[];
}

function CheckboxGroup({ legend, name, options }: { legend: string; name: string; options: Option[] }) {
  return (
    <fieldset className="grid gap-2 rounded-lg border p-4">
      <legend className="px-1 text-sm font-medium">{legend}</legend>
      {options.map((option) => (
        <label key={option.value} className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            name={name}
            value={option.value}
            defaultChecked={option.enabled}
            className="size-4 accent-primary"
          />
          {option.label}
        </label>
      ))}
    </fieldset>
  );
}

export function AlertPreferencesForm({ action, kinds, brands }: AlertPreferencesFormProps) {
  const [state, formAction] = useActionState(action, IDLE_ACTION_STATE);
  useEffect(() => {
    if (state.status === "success") toast.success(state.message);
  }, [state]);

  return (
    <form action={formAction} className="grid max-w-xl gap-4">
      <FormMessage state={state} />
      <CheckboxGroup legend="Notify me when" name="kind" options={kinds} />
      {brands.length ? <CheckboxGroup legend="For these brands" name="brand" options={brands} /> : null}
      <SubmitButton className="justify-self-start">Save preferences</SubmitButton>
    </form>
  );
}
