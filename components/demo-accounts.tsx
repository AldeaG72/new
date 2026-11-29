"use client";

import { useFormStatus } from "react-dom";
import { useTranslations } from "next-intl";
import { Building2, Loader2, ShieldCheck, Ticket } from "lucide-react";
import { demoLogin } from "@/app/actions/auth";

const ACCOUNTS = [
  { role: "fan", icon: Ticket },
  { role: "organizer", icon: Building2 },
  { role: "admin", icon: ShieldCheck },
] as const;

function Submit({ role, icon: Icon }: { role: string; icon: typeof Ticket }) {
  const { pending } = useFormStatus();
  const t = useTranslations("login");
  return (
    <button
      type="submit"
      disabled={pending}
      aria-busy={pending}
      className="group flex w-full items-center gap-3 rounded-2xl border border-line bg-bg p-3 text-left transition hover:border-accent disabled:opacity-70"
    >
      <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-surface-2 text-accent">
        {pending ? <Loader2 className="size-5 animate-spin" aria-hidden /> : <Icon className="size-5" aria-hidden />}
      </span>
      <span className="min-w-0">
        <span className="block font-semibold">{t(`demo.${role}.title`)}</span>
        <span className="block text-sm text-muted">{t(`demo.${role}.text`)}</span>
      </span>
    </button>
  );
}

/** The three ready-made demo accounts: one click, no password shown (it stays on the server). */
export function DemoAccounts({ next }: { next?: string | null }) {
  return (
    <div className="space-y-2">
      {ACCOUNTS.map(({ role, icon }) => (
        <form key={role} action={demoLogin}>
          <input type="hidden" name="role" value={role} />
          {next && role === "fan" && <input type="hidden" name="next" value={next} />}
          <Submit role={role} icon={icon} />
        </form>
      ))}
    </div>
  );
}
