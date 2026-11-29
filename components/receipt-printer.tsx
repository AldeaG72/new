"use client";

import { CheckCircle2, Loader2 } from "lucide-react";
import { AnimatePresence, motion, useReducedMotionConfig } from "framer-motion";
import { type ComponentPropsWithoutRef, createContext, type ReactNode, useContext } from "react";
import { cn } from "@/lib/utils";

/**
 * Receipt printer shown after a purchase: the machine confirms the payment, then feeds the paper
 * receipt out line by line. Adapted to biletzel (dark plastic, lime accents, no image textures).
 */

export type ReceiptPrinterStage = "processing" | "printing" | "complete";
export type ReceiptFeedMotion = "smooth" | "stepped";

type RootProps = Omit<ComponentPropsWithoutRef<"section">, "children"> & {
  /** Disables all stage transitions when false. */
  animate?: boolean;
  children: ReactNode;
  /** Whether the paper feeds continuously or one line at a time. */
  feedMotion?: ReceiptFeedMotion;
  stage: ReceiptPrinterStage;
};

type Ctx = { animate: boolean; feedMotion: ReceiptFeedMotion; shouldMove: boolean; stage: ReceiptPrinterStage };
const ReceiptPrinterContext = createContext<Ctx | null>(null);

const easeOut = [0.23, 1, 0.32, 1] as const;
const easeInOut = [0.77, 0, 0.175, 1] as const;
/** How long the paper takes to come out (the caller switches to "complete" after this). */
export const RECEIPT_PRINT_MS = 1750;

// Torn edge at the bottom of the paper.
const toothCount = 40;
const toothDepth = 4;
const toothPoints = Array.from({ length: toothCount * 2 }, (_, i) => {
  const x = 100 - ((i + 1) * 100) / (toothCount * 2);
  const y = i % 2 === 0 ? "100%" : `calc(100% - ${toothDepth}px)`;
  return `${x}% ${y}`;
}).join(", ");
const receiptClipPath = `polygon(0 0, 100% 0, 100% calc(100% - ${toothDepth}px), ${toothPoints})`;

// Stepped feed: move, pause, move… like a thermal printer.
const steppedFeed = [
  "translateY(calc(-100% + 2px))", "translateY(-91%)", "translateY(-91%)", "translateY(-81%)", "translateY(-81%)",
  "translateY(-70%)", "translateY(-70%)", "translateY(-58%)", "translateY(-58%)", "translateY(-45%)",
  "translateY(-45%)", "translateY(-32%)", "translateY(-32%)", "translateY(-20%)", "translateY(-20%)",
  "translateY(-10%)", "translateY(-10%)", "translateY(-3%)", "translateY(-3%)", "translateY(0%)",
];
const steppedTimes = [0, 0.075, 0.105, 0.18, 0.21, 0.285, 0.315, 0.39, 0.42, 0.495, 0.525, 0.6, 0.63, 0.705, 0.735, 0.81, 0.84, 0.915, 0.945, 1];

// Fine grain drawn with an SVG filter (replaces the bitmap textures of the original design).
const grain = (opacity: number) =>
  `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='2' stitchTiles='stitch'/%3E%3CfeColorMatrix values='0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 ${opacity} 0'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E")`;

function usePrinter(component: string) {
  const ctx = useContext(ReceiptPrinterContext);
  if (!ctx) throw new Error(`${component} must be used inside ReceiptPrinter.Root.`);
  return ctx;
}

function Root({ "aria-label": ariaLabel = "Receipt printer", animate = true, children, className, feedMotion = "stepped", stage, ...props }: RootProps) {
  const reduce = useReducedMotionConfig();
  return (
    <ReceiptPrinterContext.Provider value={{ animate, feedMotion, shouldMove: animate && !reduce, stage }}>
      <section aria-label={ariaLabel} className={cn("relative isolate mx-auto flex w-full max-w-sm flex-col items-center", className)} data-stage={stage} {...props}>
        {children}
      </section>
    </ReceiptPrinterContext.Provider>
  );
}

function Machine({ children, className, style, ...props }: ComponentPropsWithoutRef<"div">) {
  return (
    <div
      className={cn(
        "relative isolate w-full overflow-hidden rounded-[1.5rem] border border-white/10 bg-[#1f1f23] p-3 pb-8",
        "shadow-[0_24px_40px_-20px_rgba(0,0,0,0.9),0_6px_14px_-8px_rgba(0,0,0,0.6),inset_0_1px_0_rgba(255,255,255,0.08),inset_0_-1px_0_rgba(0,0,0,0.6)]",
        className,
      )}
      style={{ backgroundImage: grain(0.35), backgroundSize: "160px 160px", ...style }}
      {...props}
    >
      {children}
      {/* Paper slot */}
      <div aria-hidden className="absolute inset-x-6 bottom-3 z-40 h-2 rounded-[0.25rem] border border-black bg-black shadow-[inset_0_2px_4px_rgba(0,0,0,0.9)]" />
    </div>
  );
}

function Header({ children, className, ...props }: ComponentPropsWithoutRef<"div">) {
  return (
    <div className={cn("relative z-10 flex h-11 items-start justify-between px-1", className)} {...props}>
      {children}
    </div>
  );
}

function Screen({ children, className, ...props }: ComponentPropsWithoutRef<"div">) {
  return (
    <div
      className={cn(
        "relative z-10 isolate overflow-hidden rounded-[0.75rem] border border-black bg-[#0b0d08] p-4 text-fg shadow-[inset_0_2px_10px_rgba(0,0,0,0.9)]",
        "after:pointer-events-none after:absolute after:inset-0 after:z-20 after:rounded-[inherit] after:shadow-[inset_0_0_24px_4px_rgba(0,0,0,0.55)] after:content-['']",
        className,
      )}
      {...props}
    >
      {/* Faint scanlines + lime glow of the display */}
      <div aria-hidden className="pointer-events-none absolute inset-0 z-0 bg-[repeating-linear-gradient(0deg,rgba(166,229,31,0.035)_0_1px,transparent_1px_3px)]" />
      <div className="relative z-10">{children}</div>
    </div>
  );
}

function Indicator({ animate, move, stage }: { animate: boolean; move: boolean; stage: ReceiptPrinterStage }) {
  const done = stage === "complete";
  const anim = {
    animate: { opacity: 1, transform: "scale(1)" },
    exit: { opacity: animate ? 0 : 1, transform: move ? "scale(0.96)" : "scale(1)" },
    initial: { opacity: animate ? 0 : 1, transform: move ? "scale(0.94)" : "scale(1)" },
    transition: { duration: animate ? 0.16 : 0, ease: easeOut },
  };
  return (
    <span aria-hidden className="relative grid size-5 shrink-0 place-items-center">
      <AnimatePresence initial={false} mode="sync">
        {done ? (
          <motion.span key="complete" className="col-start-1 row-start-1 grid place-items-center text-accent" {...anim}>
            <CheckCircle2 className="size-[18px]" strokeWidth={2.5} />
          </motion.span>
        ) : (
          <motion.span key="working" className="col-start-1 row-start-1 grid place-items-center text-muted" {...anim}>
            <Loader2 className={cn("size-[18px]", animate && "animate-spin motion-reduce:animate-none")} strokeWidth={2.5} />
          </motion.span>
        )}
      </AnimatePresence>
    </span>
  );
}

function Status({ children, className, ...props }: Omit<ComponentPropsWithoutRef<"div">, "children"> & { children?: ReactNode }) {
  const { animate, shouldMove, stage } = usePrinter("ReceiptPrinter.Status");
  return (
    <div className={cn("flex min-w-0 items-center gap-2", className)} {...props}>
      <Indicator animate={animate} move={shouldMove} stage={stage} />
      <div aria-live="polite" role="status" className="grid min-w-0 flex-1 items-center">
        <AnimatePresence initial={false} mode="sync">
          <motion.div
            key={stage}
            className={cn("col-start-1 row-start-1 truncate text-xs font-medium leading-none", stage === "complete" ? "text-accent" : "text-muted")}
            animate={{ opacity: 1, transform: "translateY(0px)" }}
            exit={{ opacity: animate ? 0 : 1, transform: shouldMove ? "translateY(-4px)" : "translateY(0px)" }}
            initial={{ opacity: animate ? 0 : 1, transform: shouldMove ? "translateY(4px)" : "translateY(0px)" }}
            transition={{ duration: animate ? 0.18 : 0, ease: easeOut }}
          >
            {children ?? { processing: "Processing your order", printing: "Printing your receipt", complete: "Order complete" }[stage]}
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
}

function Paper({ children, className, style, ...props }: ComponentPropsWithoutRef<"article">) {
  return (
    <article
      className={cn("relative z-10 bg-[#f4f1e8] px-6 pb-9 pt-7 font-mono text-[13px] leading-relaxed text-[#121212]", className)}
      style={{ clipPath: receiptClipPath, backgroundImage: grain(0.12), backgroundSize: "160px 160px", ...style }}
      {...props}
    >
      {children}
    </article>
  );
}

function Output({ children, className, ...props }: ComponentPropsWithoutRef<"div">) {
  const { animate, feedMotion, shouldMove, stage } = usePrinter("ReceiptPrinter.Output");
  const visible = stage !== "processing";
  const stepped = feedMotion === "stepped" && stage === "printing" && shouldMove;
  return (
    // The height follows the paper; overflow-hidden makes the paper appear from the slot.
    <div className={cn("relative z-50 -mt-4 w-[calc(80%+3rem)] max-w-full overflow-hidden px-6", className)} {...props}>
      {visible && <div aria-hidden className="pointer-events-none absolute inset-x-6 -top-1 z-20 h-2 bg-black/80 blur-[6px]" />}
      <motion.div
        aria-hidden={stage !== "complete"}
        className="relative isolate before:pointer-events-none before:absolute before:inset-x-3 before:bottom-4 before:top-3 before:z-0 before:rounded-sm before:shadow-[0_10px_28px_rgba(0,0,0,0.55)] before:content-['']"
        initial={false}
        animate={{
          opacity: visible ? 1 : 0,
          transform:
            stage === "printing" && shouldMove
              ? stepped
                ? steppedFeed
                : "translateY(0%)"
              : visible || !shouldMove
                ? "translateY(0%)"
                : "translateY(calc(-100% + 2px))",
        }}
        transition={{
          opacity: { duration: animate ? 0.16 : 0, ease: easeOut },
          transform: {
            duration: shouldMove ? RECEIPT_PRINT_MS / 1000 : 0,
            ease: stepped ? "linear" : easeInOut,
            times: stepped ? steppedTimes : undefined,
          },
        }}
      >
        {children}
      </motion.div>
    </div>
  );
}

export const ReceiptPrinter = { Root, Machine, Header, Screen, Status, Output, Paper };
