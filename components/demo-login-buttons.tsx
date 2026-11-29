"use client";

import { useFormStatus } from "react-dom";
import { useTranslations } from "next-intl";
import { Building2, Loader2, ShieldCheck, Ticket } from "lucide-react";
import { demoLogin } from "@/app/actions/auth";
import { cn } from "@/lib/utils";

function SubmitButton({ role, children }: { role: "fan" | "organizer" | "admin"; children: React.ReactNode }) {
  const { pending } = useFormStatus();
  const t = useTranslations("auth");
  const Icon = role === "fan" ? Ticket : role === "admin" ? ShieldCheck : Building2;
  return (
    <button
      type="submit"
      disabled={pending}
      aria-busy={pending}
      className={cn(
        "inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-full px-6 font-semibold transition disabled:opacity-70 sm:w-auto",
        role === "fan"
          ? "bg-accent text-accent-fg hover:brightness-95"
          : "border border-line bg-surface hover:bg-surface-2",
      )}
    >
      {pending ? <Loader2 className="size-5 animate-spin" aria-hidden /> : <Icon className="size-5" aria-hidden />}
      {pending ? t("loading") : children}
    </button>
  );
}

/** One-click demo logins. Usable on the landing page and on any screen that needs an account. */
export function DemoLoginButtons({ next, only }: { next?: string; only?: "fan" | "organizer" | "admin" }) {
  const t = useTranslations("landing");
  return (
    <div className="flex flex-col gap-3 sm:flex-row">
      {(only === undefined || only === "fan") && (
        <form action={demoLogin}>
          <input type="hidden" name="role" value="fan" />
          {next && <input type="hidden" name="next" value={next} />}
          <SubmitButton role="fan">{t("demoFan")}</SubmitButton>
        </form>
      )}
      {(only === undefined || only === "organizer") && (
        <form action={demoLogin}>
          <input type="hidden" name="role" value="organizer" />
          {next && <input type="hidden" name="next" value={next} />}
          <SubmitButton role="organizer">{t("demoOrganizer")}</SubmitButton>
        </form>
      )}
      {(only === undefined || only === "admin") && (
        <form action={demoLogin}>
          <input type="hidden" name="role" value="admin" />
          {next && <input type="hidden" name="next" value={next} />}
          <SubmitButton role="admin">{t("demoAdmin")}</SubmitButton>
        </form>
      )}
    </div>
  );
}
