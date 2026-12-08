"use client";

import { Button } from "@/shared/components/ui/button";

/** Error boundary for organization pages. Details are logged server-side; only the digest is shown. */
export default function OrganizationError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="flex flex-col items-start gap-3 rounded-lg border p-6">
      <h2 className="font-semibold">Something went wrong</h2>
      <p className="text-sm text-muted-foreground">
        The page could not be loaded. {error.digest ? `Reference: ${error.digest}` : null}
      </p>
      <Button variant="outline" onClick={reset}>
        Try again
      </Button>
    </div>
  );
}
