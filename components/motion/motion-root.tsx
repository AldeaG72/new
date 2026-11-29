"use client";

import { MotionConfig } from "framer-motion";

/**
 * Every Framer Motion animation on the site follows the visitor's "reduce motion" setting:
 * transforms and layout moves are skipped, opacity changes stay (they don't cause motion sickness).
 */
export function MotionRoot({ children }: { children: React.ReactNode }) {
  return <MotionConfig reducedMotion="user">{children}</MotionConfig>;
}
