"use client";

import { useActionState, useEffect } from "react";
import { toast } from "sonner";
import { FormField } from "@/shared/components/form-field";
import { FormMessage } from "@/shared/components/form-message";
import { SubmitButton } from "@/shared/components/submit-button";
import { Label } from "@/shared/components/ui/label";
import { IDLE_ACTION_STATE, type ActionState } from "@/shared/utilities/action-state";

interface BrandFormProps {
  action: (prev: ActionState, form: FormData) => Promise<ActionState>;
  submitLabel: string;
  defaults?: { name: string; domain: string; description: string | null; aliases: string[] };
  readOnly?: boolean;
}

/** Create and edit form for a brand. The bound server action decides which operation runs. */
export function BrandForm({ action, submitLabel, defaults, readOnly = false }: BrandFormProps) {
  const [state, formAction] = useActionState(action, IDLE_ACTION_STATE);
  const fieldErrors = state.status === "error" ? state.fieldErrors : undefined;

  useEffect(() => {
    if (state.status === "success") toast.success(state.message);
  }, [state]);

  return (
    <form action={formAction} className="grid max-w-xl gap-4">
      <FormMessage state={state} />
      <fieldset disabled={readOnly} className="grid gap-4">
        <FormField name="name" label="Brand name" defaultValue={defaults?.name} error={fieldErrors?.name} required />
        <FormField
          name="domain"
          label="Primary domain"
          placeholder="acme.com"
          defaultValue={defaults?.domain}
          hint="The website AI engines should associate with this brand."
          error={fieldErrors?.domain}
          required
        />
        <FormField
          name="aliases"
          label="Alternative names (optional)"
          placeholder="Acme Analytics, Acme Inc"
          defaultValue={defaults?.aliases.join(", ")}
          hint="Comma-separated. Used to detect mentions of this brand in AI answers."
          error={fieldErrors?.aliases}
        />
        <div className="grid gap-1.5">
          <Label htmlFor="description">Description (optional)</Label>
          <textarea
            id="description"
            name="description"
            rows={4}
            defaultValue={defaults?.description ?? ""}
            className="rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-xs outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
          />
        </div>
      </fieldset>
      {readOnly ? null : <SubmitButton className="justify-self-start">{submitLabel}</SubmitButton>}
    </form>
  );
}
