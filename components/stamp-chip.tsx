"use client";

import Link from "next/link";
import { motion } from "framer-motion";
import { Check } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * A filter as a perforated ticket stub. Choosing it "stamps" it: the chip lands slightly crooked
 * and a check mark is stamped on its corner, the way a ticket is stamped at the door. The mark
 * sits outside the text, so turning a chip on never shifts the chips after it. The parent keys
 * it by its state, so the stamp plays each time it turns on.
 */
export function StampChip({ href, active, children }: { href: string; active: boolean; children: React.ReactNode }) {
  return (
    <motion.span
      initial={active ? { scale: 1.18, rotate: -5 } : false}
      animate={{ scale: 1, rotate: 0 }}
      transition={{ type: "spring", stiffness: 640, damping: 18 }}
      className="relative inline-flex shrink-0"
    >
      <Link
        href={href}
        scroll={false}
        aria-current={active ? "true" : undefined}
        className={cn(
          "inline-flex min-h-11 items-center whitespace-nowrap rounded-full border border-dashed px-4 text-sm font-medium transition-colors",
          active ? "border-accent bg-accent text-accent-fg" : "border-fg/25 text-muted hover:border-fg/60 hover:text-fg",
        )}
      >
        {children}
      </Link>
      {active && (
        <span aria-hidden className="pointer-events-none absolute -right-1 -top-1 grid size-5 place-items-center rounded-full bg-fg text-bg ring-2 ring-bg">
          <Check className="size-3" strokeWidth={3.5} />
        </span>
      )}
    </motion.span>
  );
}
