import type { Metadata } from "next";
import Link from "next/link";
import { AuthCard } from "@/modules/auth/components/auth-card";
import { ResetPasswordForm } from "@/modules/auth/components/reset-password-form";

export const metadata: Metadata = { title: "Choose a new password" };

export default async function ResetPasswordPage({ searchParams }: PageProps<"/reset-password">) {
  const { token, error } = await searchParams;
  const valid = typeof token === "string" && token.length > 0 && !error;
  return (
    <AuthCard
      title="Choose a new password"
      description={
        valid ? "Pick a password you do not use anywhere else." : "This reset link is invalid or has expired."
      }
      footer={
        <Link href="/forgot-password" className="font-medium text-primary hover:underline">
          Request a new link
        </Link>
      }
    >
      {valid ? <ResetPasswordForm token={token} /> : null}
    </AuthCard>
  );
}
