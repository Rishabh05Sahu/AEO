import { MAX_BODY_CHARS } from "@acknowleg/domain/content";
import { ActionForm } from "@/shared/components/action-form";
import { Input } from "@/shared/components/ui/input";
import type { ActionState } from "@/shared/utilities/action-state";

interface DraftEditorProps {
  action: (prev: ActionState, form: FormData) => Promise<ActionState>;
  body: string;
  metaDescription: string;
}

/**
 * CNT-34 (v1): a Markdown editor. Supported: ## headings, paragraphs, - and 1. lists, **bold**,
 * *italic*, [links](https://…). Each save is a new version, scored and fact-checked again.
 */
export function DraftEditor({ action, body, metaDescription }: DraftEditorProps) {
  return (
    <ActionForm action={action} submitLabel="Save version">
      <label className="grid gap-1.5 text-sm font-medium">
        Draft (Markdown)
        <textarea
          name="body"
          defaultValue={body}
          rows={24}
          maxLength={MAX_BODY_CHARS}
          required
          className="rounded-md border border-input bg-transparent p-3 font-mono text-sm font-normal"
        />
      </label>
      <label className="grid gap-1.5 text-sm font-medium">
        Meta description
        <Input name="metaDescription" defaultValue={metaDescription} maxLength={300} />
      </label>
    </ActionForm>
  );
}
