"use client";

import Link from "next/link";
import { motion } from "framer-motion";
import { Check } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * A filter as a perforated ticket stub. Choosing it "stamps" it: the chip lands slightly crooked
 * with a check, the way a ticket is stamped at the door. The parent keys it by its state, so the
 * stamp plays each time it turns on.
 */
export function StampChip({ href, active, children }: { href: string; active: boolean; children: React.ReactNode }) {
  return (
    <motion.span
      initial={active ? { scale: 1.18, rotate: -5 } : false}
      animate={{ scale: 1, rotate: 0 }}
      transition={{ type: "spring", stiffness: 640, damping: 18 }}
      className="inline-flex shrink-0"
    >
      <Link
        href={href}
        scroll={false}
        aria-current={active ? "true" : undefined}
        className={cn(
          "inline-flex min-h-10 items-center gap-1.5 whitespace-nowrap rounded-full border border-dashed px-4 text-sm font-medium transition-colors",
          active ? "border-accent bg-accent text-accent-fg" : "border-fg/25 text-muted hover:border-fg/60 hover:text-fg",
        )}
      >
        {children}
        {active && <Check className="size-3.5" strokeWidth={3} aria-hidden />}
      </Link>
    </motion.span>
  );
}
