"use client";

import { useRef } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { cn } from "@/lib/utils";

/**
 * A number that rolls to its new value, like a turnstile counter: up when it grows, down when it
 * shrinks. Used where a number changes because of what the person did (quantity, total, queue
 * position, live sales), so the change is noticed without a flash.
 */
export function RollingNumber({ value, children, className }: { value: number; children?: React.ReactNode; className?: string }) {
  const previous = useRef(value);
  const direction = value >= previous.current ? 1 : -1;
  previous.current = value;
  return (
    <span className={cn("relative inline-flex overflow-hidden align-bottom tabular-nums", className)}>
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.span
          key={value}
          initial={{ y: `${direction * 70}%`, opacity: 0 }}
          animate={{ y: "0%", opacity: 1 }}
          exit={{ y: `${-direction * 70}%`, opacity: 0 }}
          transition={{ type: "spring", stiffness: 520, damping: 38, mass: 0.6 }}
          className="inline-block"
        >
          {children ?? value}
        </motion.span>
      </AnimatePresence>
    </span>
  );
}
