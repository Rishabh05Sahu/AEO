import { ActionForm } from "@/shared/components/action-form";
import { FormField } from "@/shared/components/form-field";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/shared/components/ui/card";
import type { ActionState } from "@/shared/utilities/action-state";

interface Props {
  orgSlug: string;
  organizationName: string;
  deleteAction: (prev: ActionState, form: FormData) => Promise<ActionState>;
}

/** Owner-only: export everything, or delete the organization for good. */
export function DataAndDeletion({ orgSlug, organizationName, deleteAction }: Props) {
  return (
    <div className="mt-8 grid gap-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Export data</CardTitle>
          <CardDescription>
            Download everything stored for this organization as JSON: brands, prompts, answers, content, settings and
            logs. Connection secrets and key hashes are never included.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <a
            href={`/o/${orgSlug}/settings/organization/export`}
            className="inline-flex rounded-md border px-3 py-2 text-sm font-medium"
            download
          >
            Download export
          </a>
        </CardContent>
      </Card>
      <Card className="border-destructive/50">
        <CardHeader>
          <CardTitle className="text-base text-destructive">Delete organization</CardTitle>
          <CardDescription>
            Permanently deletes {organizationName} and all of its data for every member. This cannot be undone. Cancel
            any paid plan in Billing first, and download an export if you need a copy.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ActionForm action={deleteAction} submitLabel="Delete organization permanently">
            <FormField name="confirmation" label={`Type ${organizationName} to confirm`} autoComplete="off" required />
          </ActionForm>
        </CardContent>
      </Card>
    </div>
  );
}
