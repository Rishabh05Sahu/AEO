"use client";

import { useActionState, useEffect } from "react";
import { toast } from "sonner";
import { FormField } from "@/shared/components/form-field";
import { FormMessage } from "@/shared/components/form-message";
import { SubmitButton } from "@/shared/components/submit-button";
import { IDLE_ACTION_STATE, type ActionState } from "@/shared/utilities/action-state";

interface OrganizationSettingsFormProps {
  action: (prev: ActionState, form: FormData) => Promise<ActionState>;
  name: string;
  slug: string;
  readOnly: boolean;
}

export function OrganizationSettingsForm({ action, name, slug, readOnly }: OrganizationSettingsFormProps) {
  const [state, formAction] = useActionState(action, IDLE_ACTION_STATE);
  const fieldErrors = state.status === "error" ? state.fieldErrors : undefined;

  useEffect(() => {
    if (state.status === "success") toast.success(state.message);
  }, [state]);

  return (
    <form action={formAction} className="grid max-w-xl gap-4">
      <FormMessage state={state} />
      <FormField
        name="name"
        label="Organization name"
        defaultValue={name}
        disabled={readOnly}
        error={fieldErrors?.name}
        required
      />
      <FormField name="slug" label="URL slug" defaultValue={slug} disabled hint="Slugs cannot be changed yet." />
      {readOnly ? null : <SubmitButton className="justify-self-start">Save changes</SubmitButton>}
    </form>
  );
}
