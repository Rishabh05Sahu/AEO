import type { Metadata, Route } from "next";
import Link from "next/link";
import { AuthCard } from "@/modules/auth/components/auth-card";
import { SignUpForm } from "@/modules/auth/components/sign-up-form";
import { safeRedirectPath } from "@/shared/utilities/safe-redirect";

export const metadata: Metadata = { title: "Create account" };

export default async function SignUpPage({ searchParams }: PageProps<"/sign-up">) {
  const { next } = await searchParams;
  // New accounts go to onboarding unless they arrived from an invitation link.
  const redirectTo = safeRedirectPath(next, "/onboarding");
  const signInHref = (
    redirectTo === "/onboarding" ? "/sign-in" : `/sign-in?next=${encodeURIComponent(redirectTo)}`
  ) as Route;

  return (
    <AuthCard
      title="Create your account"
      description="Start tracking how AI answer engines see your brand."
      footer={
        <span>
          Already have an account?{" "}
          <Link href={signInHref} className="font-medium text-primary hover:underline">
            Sign in
          </Link>
        </span>
      }
    >
      <SignUpForm redirectTo={redirectTo} />
    </AuthCard>
  );
}
