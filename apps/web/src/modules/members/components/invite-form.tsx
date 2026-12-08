"use client";

import { CopyIcon } from "lucide-react";
import { useActionState } from "react";
import { toast } from "sonner";
import { FormField } from "@/shared/components/form-field";
import { FormMessage } from "@/shared/components/form-message";
import { SubmitButton } from "@/shared/components/submit-button";
import { Alert, AlertDescription } from "@/shared/components/ui/alert";
import { Button } from "@/shared/components/ui/button";
import { Label } from "@/shared/components/ui/label";
import { IDLE_ACTION_STATE, type ActionState } from "@/shared/utilities/action-state";

interface InviteFormProps {
  action: (prev: ActionState, form: FormData) => Promise<ActionState>;
  canInviteOwners: boolean;
}

/** Creates an invitation and shows its one-time link. */
export function InviteForm({ action, canInviteOwners }: InviteFormProps) {
  const [state, formAction] = useActionState(action, IDLE_ACTION_STATE);
  const fieldErrors = state.status === "error" ? state.fieldErrors : undefined;
  const link = state.status === "success" ? state.value : undefined;

  async function copy(value: string) {
    await navigator.clipboard.writeText(value);
    toast.success("Link copied");
  }

  return (
    <form action={formAction} className="grid gap-4 rounded-lg border p-4">
      <FormMessage state={state} />
      <div className="grid gap-4 md:grid-cols-[1fr_10rem]">
        <FormField name="email" label="Email to invite" type="email" error={fieldErrors?.email} required />
        <div className="grid gap-1.5">
          <Label htmlFor="invite-role">Role</Label>
          <select
            id="invite-role"
            name="role"
            defaultValue="member"
            className="h-9 rounded-md border border-input bg-transparent px-2 text-sm"
          >
            {canInviteOwners ? <option value="owner">Owner</option> : null}
            <option value="admin">Admin</option>
            <option value="member">Member</option>
            <option value="viewer">Viewer</option>
          </select>
        </div>
      </div>
      <SubmitButton className="justify-self-start">Create invitation link</SubmitButton>
      {link && state.status === "success" ? (
        <Alert>
          <AlertDescription className="grid gap-2">
            <span>{state.message}</span>
            <div className="flex items-center gap-2">
              <code className="truncate rounded bg-muted px-2 py-1 text-xs" data-testid="invite-link">
                {link}
              </code>
              <Button type="button" variant="outline" size="sm" onClick={() => void copy(link)}>
                <CopyIcon aria-hidden /> Copy
              </Button>
            </div>
          </AlertDescription>
        </Alert>
      ) : null}
    </form>
  );
}
