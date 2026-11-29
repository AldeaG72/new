"use client";

import { useOptimistic, useTransition } from "react";
import { useTranslations } from "next-intl";
import { setShareAttendance } from "@/app/me/actions";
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
        className={cn("relative h-8 w-14 shrink-0 rounded-full transition", on ? "bg-accent" : "bg-surface-2")}
      >
        <span className={cn("absolute top-1 size-6 rounded-full bg-white transition-all", on ? "left-7" : "left-1")} />
      </button>
    </div>
  );
}
