import { isAppError } from "@acknowleg/core";
import { previewInvitation, type InvitationPreview } from "@acknowleg/domain/invitations";
import type { Metadata, Route } from "next";
import type { ReactNode } from "react";
import Link from "next/link";
import { acceptInvitationAction } from "@/modules/members/invitation-actions";
import { getSessionUser } from "@/server/session";
import { ActionButton } from "@/shared/components/action-button";
import { Button } from "@/shared/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/shared/components/ui/card";

export const metadata: Metadata = { title: "Invitation" };

async function loadPreview(token: string): Promise<InvitationPreview | null> {
  try {
    return await previewInvitation(token);
  } catch (error) {
    if (isAppError(error) && error.code === "NOT_FOUND") return null;
    throw error;
  }
}

function Shell({ title, description, children }: { title: string; description: string; children?: ReactNode }) {
  return (
    <main className="flex min-h-dvh items-center justify-center bg-muted/40 p-6">
      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle className="text-xl">{title}</CardTitle>
          <CardDescription>{description}</CardDescription>
        </CardHeader>
        {children ? <CardContent className="grid gap-3">{children}</CardContent> : null}
      </Card>
    </main>
  );
}

export default async function InvitePage({ params }: PageProps<"/invite/[token]">) {
  const { token } = await params;
  const [preview, user] = await Promise.all([loadPreview(token), getSessionUser()]);

  if (!preview) return <Shell title="Invitation not found" description="This link is invalid. Ask for a new one." />;
  if (preview.status !== "pending") {
    return (
      <Shell title={`This invitation is ${preview.status}`} description="Ask an admin for a new invitation link." />
    );
  }

  const description = `You have been invited to join ${preview.organizationName} as ${preview.role}.`;
  const next = encodeURIComponent(`/invite/${token}`);

  if (!user) {
    return (
      <Shell title="Join your team" description={`${description} Sign in or create an account with ${preview.email}.`}>
        <Button asChild>
          <Link href={`/sign-up?next=${next}` as Route}>Create account</Link>
        </Button>
        <Button asChild variant="outline">
          <Link href={`/sign-in?next=${next}` as Route}>I already have an account</Link>
        </Button>
      </Shell>
    );
  }

  const emailMatches = user.email.toLowerCase() === preview.email;
  return (
    <Shell
      title="Join your team"
      description={
        emailMatches
          ? description
          : `${description} It was sent to ${preview.email}, but you are signed in as ${user.email}.`
      }
    >
      {emailMatches ? (
        <ActionButton action={acceptInvitationAction.bind(null, token)}>Accept invitation</ActionButton>
      ) : null}
    </Shell>
  );
}
