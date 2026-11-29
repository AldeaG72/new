import { cn } from "@/lib/utils";

// biletzel brand mark (from the supplied logo): an outlined ticket with side notches,
// a smiling face and a dashed tear line. Pure SVG so it stays sharp at every size.
export const TICKET_PATH =
  "M6 2H58a4 4 0 0 1 4 4V12a5 5 0 0 0 0 10V28a4 4 0 0 1-4 4H6a4 4 0 0 1-4-4V22a5 5 0 0 0 0-10V6a4 4 0 0 1 4-4Z";

export function LogoMark({ className, title }: { className?: string; title?: string }) {
  return (
    <svg
      viewBox="0 0 64 34"
      role={title ? "img" : undefined}
      aria-hidden={title ? undefined : true}
      aria-label={title}
      className={cn("h-7 w-auto shrink-0", className)}
      fill="none"
      stroke="var(--color-accent)"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={TICKET_PATH} strokeWidth="2.6" />
      <path d="M50 6.5V27.5" strokeWidth="2.4" strokeDasharray="2 3" />
      <path d="M17 14.5a3 3 0 0 1 6 0M29 14.5a3 3 0 0 1 6 0" strokeWidth="2.4" />
      <path d="M19 20Q26 26.5 33 20" strokeWidth="2.6" />
    </svg>
  );
}

/** Wordmark: "bilet" in white + "zel" in lime, optional slogan underneath. */
export function Logo({ className, withSlogan = false }: { className?: string; withSlogan?: boolean }) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <LogoMark />
      <span className="flex flex-col leading-none">
        <span className="font-brand text-[1.45rem] font-extrabold tracking-tight">
          bilet<span className="text-accent">zel</span>
        </span>
        {withSlogan && (
          <span className="mt-1 hidden font-brand text-[10px] font-semibold tracking-[0.08em] text-muted sm:block">
            Zone · Evenimente · Live
          </span>
        )}
      </span>
    </span>
  );
}
