"use client";

import { Loader2Icon } from "lucide-react";
import { Alert, AlertDescription } from "@/shared/components/ui/alert";
import { Button } from "@/shared/components/ui/button";
import { FormField } from "@/shared/components/form-field";
import { formText } from "@/shared/utilities/form-data";
import { authClient } from "../auth-client";
import { useAuthSubmit } from "./use-auth-submit";

/** The same message whether or not the address has an account, so the form reveals nothing. */
const SENT = "If an account exists for that email, we sent a link to choose a new password. It works for one hour.";

export function ForgotPasswordForm() {
  const { error, message, pending, onSubmit } = useAuthSubmit(
    (form) => authClient.requestPasswordReset({ email: formText(form, "email"), redirectTo: "/reset-password" }),
    null,
    () => SENT,
  );

  if (message) {
    return (
      <Alert role="status">
        <AlertDescription>{message}</AlertDescription>
      </Alert>
    );
  }
  return (
    <form onSubmit={onSubmit} className="grid gap-4">
      {error ? (
        <Alert variant="destructive" role="alert">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}
      <FormField name="email" label="Work email" type="email" autoComplete="email" required />
      <Button type="submit" disabled={pending}>
        {pending ? <Loader2Icon className="animate-spin" aria-hidden /> : null}
        Send reset link
      </Button>
    </form>
  );
}
