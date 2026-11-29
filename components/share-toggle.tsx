"use client";

import { useOptimistic, useTransition } from "react";
import { useTranslations } from "next-intl";
import { setShareAttendance } from "@/app/me/actions";
import { motion } from "framer-motion";
import { cn } from "@/lib/utils";

export function ShareToggle({ initial }: { initial: boolean }) {
  const t = useTranslations("profile");
  const [, start] = useTransition();
  const [on, setOn] = useOptimistic(initial);
  return (
    <div className="flex items-center justify-between gap-4 rounded-card border border-line bg-surface p-4">
      <div>
        <p className="font-medium">{t("share")}</p>
        <p className="text-sm text-muted">{on ? t("shareOn") : t("shareOff")}</p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-label={t("share")}
        onClick={() =>
          start(async () => {
            setOn(!on);
            await setShareAttendance(!on);
          })
        }
        className={cn("relative flex h-8 w-14 shrink-0 items-center rounded-full p-1 transition-colors", on ? "justify-end bg-accent" : "justify-start bg-surface-2")}
      >
        {/* The knob springs across and squashes a little, like a physical switch */}
        <motion.span layout transition={{ type: "spring", stiffness: 700, damping: 32 }} whileTap={{ scaleX: 1.25 }} className="size-6 rounded-full bg-white shadow" />
      </button>
    </div>
  );
}
