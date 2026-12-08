"use client";

import { useState } from "react";
import { Input } from "@/shared/components/ui/input";

/** A local date-time picker that submits an ISO instant (UTC), so the server never guesses the time zone. */
export function ScheduleInput({ name }: { name: string }) {
  const [iso, setIso] = useState("");
  return (
    <label className="grid gap-1.5 text-sm font-medium">
      Publish at (your time, only for “Schedule”)
      <Input
        type="datetime-local"
        onChange={(event) => {
          const value = event.target.value;
          setIso(value ? new Date(value).toISOString() : "");
        }}
      />
      <input type="hidden" name={name} value={iso} />
    </label>
  );
}
