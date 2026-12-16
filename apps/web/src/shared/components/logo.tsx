import { useId } from "react";
import { cn } from "@/shared/utilities/cn";

/** Statwide mark: rising signal bars under an AI spark, on the brand gradient. */
export function LogoMark({ className }: { className?: string }) {
  const id = useId();
  return (
    <svg viewBox="0 0 32 32" className={cn("size-7 shrink-0", className)} aria-hidden>
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="oklch(0.58 0.24 285)" />
          <stop offset="0.55" stopColor="oklch(0.62 0.2 320)" />
          <stop offset="1" stopColor="oklch(0.72 0.14 200)" />
        </linearGradient>
      </defs>
      <rect width="32" height="32" rx="8" fill={`url(#${id})`} />
      <rect x="7" y="18" width="4" height="7" rx="1.5" fill="white" fillOpacity="0.7" />
      <rect x="14" y="14" width="4" height="11" rx="1.5" fill="white" fillOpacity="0.85" />
      <rect x="21" y="19" width="4" height="6" rx="1.5" fill="white" fillOpacity="0.7" />
      <path d="M23 5.5l1.1 2.9 2.9 1.1-2.9 1.1L23 13.5l-1.1-2.9L19 9.5l2.9-1.1z" fill="white" />
    </svg>
  );
}

export function Logo({ className, label = "Statwide" }: { className?: string; label?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2 font-semibold tracking-tight", className)}>
      <LogoMark />
      <span>{label}</span>
    </span>
  );
}
