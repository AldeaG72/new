import { LogoMark } from "@/components/logo";
import { cn } from "@/lib/utils";

/** A sample ticket rendered with a template (also used for the printable / PDF view). */
export function TicketPreview({ layout, accent, footer, print = false }: { layout: string; accent: string; footer?: string | null; print?: boolean }) {
  const dark = layout !== "minimal";
  return (
    <div
      className={cn("overflow-hidden rounded-2xl border", print ? "mx-auto max-w-[680px]" : "", dark ? "border-white/10 bg-[#0b0b0c] text-white" : "border-black/10 bg-white text-black")}
      style={{ ["--t-accent" as string]: accent }}
    >
      <div className={cn("flex items-center justify-between px-5 py-3", layout === "festival" ? "bg-[var(--t-accent)] text-black" : "")}>
        <span className="flex items-center gap-2 font-brand text-lg font-extrabold">
          <LogoMark className="h-5" /> bilet<span style={{ color: layout === "festival" ? "#000" : accent }}>zel</span>
        </span>
        <span className="text-xs font-semibold uppercase tracking-widest opacity-80">{layout === "festival" ? "Wristband exchange" : "E-ticket"}</span>
      </div>
      <div className={cn("grid gap-4 p-5", layout === "minimal" ? "grid-cols-1" : "grid-cols-[1fr_120px]")}>
        <div className="space-y-1">
          <p className="text-xs font-semibold uppercase tracking-wide" style={{ color: layout === "minimal" ? "#555" : accent }}>Sat 9 Jan · 20:00</p>
          <p className="font-display text-2xl font-bold leading-tight">Cluj Electric Weekender</p>
          <p className="text-sm opacity-70">Hala Fabricii · Str. Fabricii 12, Cluj-Napoca</p>
          <div className="flex gap-6 pt-3 text-sm">
            <div><p className="text-[10px] uppercase opacity-60">Ticket</p><p className="font-semibold">Wave 2 · #1</p></div>
            <div><p className="text-[10px] uppercase opacity-60">Holder</p><p className="font-semibold">Alex (demo)</p></div>
            <div><p className="text-[10px] uppercase opacity-60">Order</p><p className="font-mono text-xs">7DA6-11BF</p></div>
          </div>
        </div>
        <div className={cn("grid aspect-square place-items-center rounded-xl bg-white p-2", layout === "minimal" && "w-32")}>
          {/* Placeholder pattern: the real ticket shows the rotating signed QR in the app. */}
          <div className="grid size-full grid-cols-7 gap-[2px]">
            {Array.from({ length: 49 }, (_, i) => (
              <span key={i} className={(i * 37 + (i % 5) * 11) % 3 === 0 ? "bg-black" : "bg-white"} />
            ))}
          </div>
        </div>
      </div>
      {footer && <p className={cn("border-t px-5 py-3 text-xs opacity-70", dark ? "border-white/10" : "border-black/10")}>{footer}</p>}
    </div>
  );
}
