import type { MonitoringSchedule } from "@acknowleg/db";
import { ActionButton } from "@/shared/components/action-button";
import { AutoRefresh } from "@/shared/components/auto-refresh";
import { ScheduleForm } from "@/shared/components/schedule-form";
import type { ActionState } from "@/shared/utilities/action-state";
import { formatDateTime } from "@/shared/utilities/format";

interface MonitoringControlsProps {
  summary: string;
  pendingRuns: number;
  schedule: MonitoringSchedule | null;
  runAction: ((prev: ActionState) => Promise<ActionState>) | null;
  scheduleAction: ((prev: ActionState, form: FormData) => Promise<ActionState>) | null;
}

/** Run-now button, automatic schedule and what the scheduler last did. */
export function MonitoringControls({
  summary,
  pendingRuns,
  schedule,
  runAction,
  scheduleAction,
}: MonitoringControlsProps) {
  const enabled = schedule?.isEnabled ?? false;
  return (
    <div className="space-y-2">
      {pendingRuns > 0 ? <AutoRefresh /> : null}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          {summary}
          {pendingRuns > 0 ? ` · ${pendingRuns} run(s) in progress…` : ""}
        </p>
        <div className="flex flex-wrap items-center gap-3">
          {scheduleAction ? (
            <ScheduleForm
              action={scheduleAction}
              label="Automatic monitoring"
              frequency={enabled && schedule ? schedule.frequency : "off"}
            />
          ) : null}
          {runAction ? <ActionButton action={runAction}>Run monitoring now</ActionButton> : null}
        </div>
      </div>
      {enabled && schedule ? (
        <p className="text-xs text-muted-foreground">
          Next automatic run: {formatDateTime(schedule.nextRunAt)}
          {schedule.lastRunAt
            ? ` · Last: ${formatDateTime(schedule.lastRunAt)} — ${schedule.lastResult ?? "pending"}`
            : ""}
        </p>
      ) : null}
    </div>
  );
}
