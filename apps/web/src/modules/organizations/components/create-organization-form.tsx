"use client";

import { useActionState } from "react";
import { FormField } from "@/shared/components/form-field";
import { FormMessage } from "@/shared/components/form-message";
import { SubmitButton } from "@/shared/components/submit-button";
import { IDLE_ACTION_STATE } from "@/shared/utilities/action-state";
import { createOrganizationAction } from "../actions";

export function CreateOrganizationForm() {
  const [state, action] = useActionState(createOrganizationAction, IDLE_ACTION_STATE);
  const fieldErrors = state.status === "error" ? state.fieldErrors : undefined;

  return (
    <form action={action} className="grid gap-4">
      <FormMessage state={state} />
      <FormField name="name" label="Organization name" placeholder="Acme Inc." error={fieldErrors?.name} required />
      <FormField
        name="slug"
        label="URL slug (optional)"
        placeholder="acme"
        hint="Lowercase letters, numbers and hyphens. Generated from the name if empty."
        error={fieldErrors?.slug}
      />
      <SubmitButton>Create organization</SubmitButton>
    </form>
  );
}
