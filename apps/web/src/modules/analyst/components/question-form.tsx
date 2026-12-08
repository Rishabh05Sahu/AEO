import { ActionForm } from "@/shared/components/action-form";
import type { ActionState } from "@/shared/utilities/action-state";

interface QuestionFormProps {
  action: (prev: ActionState, form: FormData) => Promise<ActionState>;
  label: string;
  placeholder?: string;
}

export function QuestionForm({ action, label, placeholder }: QuestionFormProps) {
  return (
    <ActionForm action={action} submitLabel="Ask" resetOnSuccess>
      <label className="grid gap-1.5 text-sm font-medium">
        {label}
        <textarea
          name="question"
          rows={2}
          required
          minLength={3}
          maxLength={1000}
          placeholder={placeholder}
          className="rounded-md border border-input bg-transparent p-2 text-sm font-normal"
        />
      </label>
    </ActionForm>
  );
}
