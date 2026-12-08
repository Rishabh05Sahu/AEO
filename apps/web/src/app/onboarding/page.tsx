import type { Metadata } from "next";
import { CreateOrganizationForm } from "@/modules/organizations/components/create-organization-form";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/shared/components/ui/card";
import { requireUser } from "@/server/session";

export const metadata: Metadata = { title: "Create organization" };

export default async function OnboardingPage() {
  const user = await requireUser();
  return (
    <main className="flex min-h-dvh items-center justify-center bg-muted/40 p-6">
      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle className="text-xl">Create an organization</CardTitle>
          <CardDescription>
            Welcome, {user.name}. An organization holds your brands, team and data. Agencies can create one per client.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <CreateOrganizationForm />
        </CardContent>
      </Card>
    </main>
  );
}
