"use client";

import { Loader2Icon } from "lucide-react";
import Link from "next/link";
import { Alert, AlertDescription } from "@/shared/components/ui/alert";
import { Button } from "@/shared/components/ui/button";
import { FormField } from "@/shared/components/form-field";
import { formText } from "@/shared/utilities/form-data";
import { authClient } from "../auth-client";
import { useAuthSubmit } from "./use-auth-submit";

const MIN_PASSWORD_LENGTH = 10;

export function ResetPasswordForm({ token }: { token: string }) {
  const { error, message, pending, onSubmit } = useAuthSubmit(
    (form) => authClient.resetPassword({ newPassword: formText(form, "password"), token }),
    null,
    () => "Your password was changed and other sessions were signed out.",
  );

  if (message) {
    return (
      <div className="grid gap-4">
        <Alert role="status">
          <AlertDescription>{message}</AlertDescription>
        </Alert>
        <Button asChild>
          <Link href="/sign-in">Sign in</Link>
        </Button>
      </div>
    );
  }
  return (
    <form onSubmit={onSubmit} className="grid gap-4">
      {error ? (
        <Alert variant="destructive" role="alert">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}
      <FormField
        name="password"
        label="New password"
        type="password"
        autoComplete="new-password"
        minLength={MIN_PASSWORD_LENGTH}
        hint={`At least ${MIN_PASSWORD_LENGTH} characters.`}
        required
      />
      <Button type="submit" disabled={pending}>
        {pending ? <Loader2Icon className="animate-spin" aria-hidden /> : null}
        Change password
      </Button>
    </form>
  );
}
