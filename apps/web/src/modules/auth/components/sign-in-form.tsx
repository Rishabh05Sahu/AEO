"use client";

import { Loader2Icon } from "lucide-react";
import type { Route } from "next";
import { Alert, AlertDescription } from "@/shared/components/ui/alert";
import { Button } from "@/shared/components/ui/button";
import { FormField } from "@/shared/components/form-field";
import { formText } from "@/shared/utilities/form-data";
import { authClient } from "../auth-client";
import { useAuthSubmit } from "./use-auth-submit";

export function SignInForm({ redirectTo }: { redirectTo: Route }) {
  const { error, pending, onSubmit } = useAuthSubmit(
    (form) => authClient.signIn.email({ email: formText(form, "email"), password: formText(form, "password") }),
    redirectTo,
  );

  return (
    <form onSubmit={onSubmit} className="grid gap-4">
      {error ? (
        <Alert variant="destructive" role="alert">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}
      <FormField name="email" label="Work email" type="email" autoComplete="email" required />
      <FormField name="password" label="Password" type="password" autoComplete="current-password" required />
      <Button type="submit" disabled={pending}>
        {pending ? <Loader2Icon className="animate-spin" aria-hidden /> : null}
        Sign in
      </Button>
    </form>
  );
}
