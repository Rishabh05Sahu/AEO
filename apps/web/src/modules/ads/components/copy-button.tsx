"use client";

import { toast } from "sonner";
import { Button } from "@/shared/components/ui/button";

/** Copies text to the clipboard. */
export function CopyButton({ text, label = "Copy" }: { text: string; label?: string }) {
  return (
    <Button
      type="button"
      size="sm"
      variant="outline"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          toast.success("Copied");
        } catch {
          toast.error("Could not copy; select the text instead");
        }
      }}
    >
      {label}
    </Button>
  );
}
