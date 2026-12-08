"use client";

import type { Route } from "next";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

type AuthResult = { error: { message?: string | undefined } | null; data?: unknown };

/**
 * Shared submit handling for the auth forms. `notice` lets a form stay on the page with a message
 * instead of redirecting (e.g. "check your email" when no session was created).
 */
export function useAuthSubmit(
  submit: (form: FormData) => Promise<AuthResult>,
  redirectTo: Route | null,
  notice?: (result: AuthResult) => string | null,
) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError(null);
    const result = await submit(new FormData(event.currentTarget));
    if (result.error) {
      setError(result.error.message ?? "Something went wrong. Please try again.");
      setPending(false);
      return;
    }
    const text = notice?.(result) ?? null;
    if (text || !redirectTo) {
      setMessage(text);
      setPending(false);
      return;
    }
    router.replace(redirectTo);
    router.refresh();
  }

  return { error, message, pending, onSubmit };
}
