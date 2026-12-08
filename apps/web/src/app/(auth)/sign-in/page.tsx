import type { Metadata, Route } from "next";
import Link from "next/link";
import { AuthCard } from "@/modules/auth/components/auth-card";
import { SignInForm } from "@/modules/auth/components/sign-in-form";
import { safeRedirectPath } from "@/shared/utilities/safe-redirect";

export const metadata: Metadata = { title: "Sign in" };

export default async function SignInPage({ searchParams }: PageProps<"/sign-in">) {
  const { next } = await searchParams;
  const redirectTo = safeRedirectPath(next);
  const signUpHref = (redirectTo === "/" ? "/sign-up" : `/sign-up?next=${encodeURIComponent(redirectTo)}`) as Route;

  return (
    <AuthCard
      title="Sign in"
      description="Welcome back. Sign in to your workspace."
      footer={
        <span>
          New here?{" "}
          <Link href={signUpHref} className="font-medium text-primary hover:underline">
            Create an account
          </Link>
        </span>
      }
    >
      <SignInForm redirectTo={redirectTo} />
      <p className="mt-4 text-center text-sm">
        <Link href="/forgot-password" className="text-muted-foreground hover:underline">
          Forgot your password?
        </Link>
      </p>
    </AuthCard>
  );
}
