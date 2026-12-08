"use client";

import { Loader2Icon } from "lucide-react";
import type { Route } from "next";
import { Alert, AlertDescription } from "@/shared/components/ui/alert";
import { Button } from "@/shared/components/ui/button";
import { FormField } from "@/shared/components/form-field";
import { formText } from "@/shared/utilities/form-data";
import { authClient } from "../auth-client";
import { useAuthSubmit } from "./use-auth-submit";

const MIN_PASSWORD_LENGTH = 10;

export function SignUpForm({ redirectTo }: { redirectTo: Route }) {
  const { error, message, pending, onSubmit } = useAuthSubmit(
    (form) =>
      authClient.signUp.email({
        name: formText(form, "name"),
        email: formText(form, "email"),
        password: formText(form, "password"),
        callbackURL: redirectTo,
      }),
    redirectTo,
    // With email verification required, sign-up creates no session until the link is opened.
    (result) =>
      (result.data as { token?: string | null } | null)?.token
        ? null
        : "Check your email: we sent a link to confirm your address. Open it to continue.",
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
      <FormField name="name" label="Full name" autoComplete="name" required />
      <FormField name="email" label="Work email" type="email" autoComplete="email" required />
      <FormField
        name="password"
        label="Password"
        type="password"
        autoComplete="new-password"
        minLength={MIN_PASSWORD_LENGTH}
        hint={`At least ${MIN_PASSWORD_LENGTH} characters.`}
        required
      />
      <Button type="submit" disabled={pending}>
        {pending ? <Loader2Icon className="animate-spin" aria-hidden /> : null}
        Create account
      </Button>
    </form>
  );
}
