import { cn } from "@/lib/utils";

/** Pulse wordmark: a heartbeat line inside a rounded tile + the name. */
export function Logo({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2", className)}>
      <svg viewBox="0 0 32 32" aria-hidden="true" className="size-8">
        <rect width="32" height="32" rx="9" fill="var(--color-accent)" />
        <path
          d="M5 17h5l3-7 4 13 3-9 2 3h5"
          fill="none"
          stroke="var(--color-accent-fg)"
          strokeWidth="2.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      <span className="font-display text-xl font-bold tracking-tight">Pulse</span>
    </span>
  );
}
