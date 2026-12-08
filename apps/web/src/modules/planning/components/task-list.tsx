import type { getProject } from "@acknowleg/domain/opportunities";
import { addTaskAction, setTaskStatusAction } from "@/modules/planning/actions";
import { ActionButton } from "@/shared/components/action-button";
import { ActionForm } from "@/shared/components/action-form";
import { Input } from "@/shared/components/ui/input";

type Data = Awaited<ReturnType<typeof getProject>>;

const NEXT: Record<string, { status: "todo" | "in_progress" | "done"; label: string }> = {
  todo: { status: "in_progress", label: "Start" },
  in_progress: { status: "done", label: "Done" },
  done: { status: "todo", label: "Reopen" },
};
const STATUS_LABEL: Record<string, string> = { todo: "To do", in_progress: "In progress", done: "Done" };

interface TaskListProps {
  orgSlug: string;
  brandId: string;
  data: Data;
  canWrite: boolean;
}

/** AGT-16..18: tasks with assignee, due date and status. */
export function TaskList({ orgSlug, brandId, data, canWrite }: TaskListProps) {
  const projectId = data.project.id;
  return (
    <div className="space-y-3">
      {data.tasks.length ? (
        <ul className="divide-y rounded-lg border text-sm" aria-label="Tasks">
          {data.tasks.map((t) => (
            <li key={t.id} className="flex flex-wrap items-center justify-between gap-2 p-2">
              <span className={t.status === "done" ? "text-muted-foreground line-through" : undefined}>
                {t.title}
                <span className="block text-xs text-muted-foreground no-underline">
                  {STATUS_LABEL[t.status]}
                  {t.assignee ? ` · ${t.assignee}` : ""}
                  {t.dueDate ? ` · due ${t.dueDate.toISOString().slice(0, 10)}` : ""}
                </span>
              </span>
              {canWrite ? (
                <ActionButton
                  size="sm"
                  variant="outline"
                  action={setTaskStatusAction.bind(null, orgSlug, brandId, projectId, t.id, NEXT[t.status]!.status)}
                >
                  {NEXT[t.status]!.label}
                </ActionButton>
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">No tasks.</p>
      )}
      {canWrite ? (
        <ActionForm
          action={addTaskAction.bind(null, orgSlug, brandId, projectId)}
          submitLabel="Add task"
          resetOnSuccess
        >
          <div className="grid gap-3 md:grid-cols-[2fr_1fr_1fr]">
            <label className="grid gap-1.5 text-sm font-medium">
              Task
              <Input name="title" required minLength={2} maxLength={300} />
            </label>
            <label className="grid gap-1.5 text-sm font-medium">
              Assignee
              <select
                name="assigneeId"
                defaultValue=""
                className="h-9 rounded-md border border-input bg-transparent px-2 text-sm font-normal"
              >
                <option value="">Unassigned</option>
                {data.people.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="grid gap-1.5 text-sm font-medium">
              Due
              <Input name="dueDate" type="date" />
            </label>
          </div>
        </ActionForm>
      ) : null}
    </div>
  );
}
