"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { AnimatePresence, motion } from "framer-motion";
import { BarChart3, Box, Coins, Gauge, LayoutTemplate, Megaphone, Settings, Ticket, Users, X } from "lucide-react";
import { LogoMark } from "@/components/logo";
import { ADMIN_NAV, type NavSection } from "@/lib/admin/nav";
import { cn } from "@/lib/utils";

const ICONS = { gauge: Gauge, ticket: Ticket, chart: BarChart3, coins: Coins, box: Box, users: Users, megaphone: Megaphone, layout: LayoutTemplate, settings: Settings } as const;

function sectionOf(path: string): string {
  if (path === "/admin") return "dashboard";
  for (const s of ADMIN_NAV) if (s.groups?.some((g) => g.items.some((i) => path === i.href || path.startsWith(`${i.href}/`)))) return s.key;
  return "dashboard";
}

/** Icon rail + flyout with grouped links; the content area stays on the right. */
export function AdminShell({ children }: { children: React.ReactNode }) {
  const t = useTranslations("admin");
  const path = usePathname();
  const [open, setOpen] = useState<string | null>(null);
  const current = sectionOf(path);
  const section = ADMIN_NAV.find((s) => s.key === open);

  useEffect(() => setOpen(null), [path]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div className="flex min-h-dvh">
      <nav aria-label={t("brand")} className="sticky top-0 z-40 flex h-dvh print:hidden w-[76px] shrink-0 flex-col items-stretch border-r border-line bg-[#0f0f11] sm:w-[92px]">
        <Link href="/" className="grid place-items-center py-4" aria-label="biletzel">
          <LogoMark className="h-6" />
        </Link>
        <div className="mx-4 mb-2 border-t border-line" />
        <ul className="scroll-fade flex-1 overflow-y-auto pb-8 pt-3">
          {ADMIN_NAV.map((s: NavSection) => {
            const Icon = ICONS[s.icon as keyof typeof ICONS];
            const active = current === s.key || open === s.key;
            const cls = cn(
              "flex w-full flex-col items-center gap-1 py-3 text-[10px] font-semibold uppercase tracking-wide transition sm:text-[11px]",
              active ? "bg-surface-2 text-accent" : "text-muted hover:bg-surface hover:text-fg",
            );
            return (
              <li key={s.key} className="relative">
                {active && <motion.span layoutId="admin-rail-marker" aria-hidden className="absolute inset-y-2 left-0 w-1 rounded-r-full bg-accent" transition={{ type: "spring", stiffness: 520, damping: 40 }} />}
                {s.href ? (
                  <Link href={s.href} className={cls} aria-current={current === s.key ? "page" : undefined}>
                    <Icon className="size-6" aria-hidden />
                    {t(`nav.${s.key}`)}
                  </Link>
                ) : (
                  <button type="button" className={cls} aria-expanded={open === s.key} onClick={() => setOpen(open === s.key ? null : s.key)}>
                    <Icon className="size-6" aria-hidden />
                    {t(`nav.${s.key}`)}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      </nav>

      <AnimatePresence>
      {section?.groups && (
        <>
          <motion.button
            key="backdrop"
            type="button"
            aria-label="Close"
            className="fixed inset-0 z-30 bg-black/50"
            onClick={() => setOpen(null)}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
          />
          <motion.aside
            key="flyout"
            initial={{ x: -24, opacity: 0 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: -24, opacity: 0 }}
            transition={{ type: "spring", stiffness: 520, damping: 40 }}
            className="scroll-fade fixed left-[76px] top-0 z-40 h-dvh w-[min(320px,calc(100vw-76px))] overflow-y-auto border-r border-line bg-surface p-6 shadow-2xl sm:left-[92px]"
          >
            <div className="mb-6 flex items-center justify-between">
              <h2 className="font-display text-2xl font-bold">{t(`nav.${section.key}`)}</h2>
              <button type="button" onClick={() => setOpen(null)} aria-label="Close" className="grid size-10 place-items-center rounded-full text-muted hover:bg-surface-2 hover:text-fg">
                <X className="size-5" aria-hidden />
              </button>
            </div>
            {section.groups.map((g) => (
              <div key={g.key} className="mb-6">
                <p className="mb-2 text-sm font-semibold text-muted">{t(`groups.${g.key}`)}</p>
                <ul className="space-y-0.5">
                  {g.items.map((i) => (
                    <li key={i.href}>
                      <Link
                        href={i.href}
                        className={cn("block rounded-lg px-3 py-2.5 font-medium hover:bg-surface-2", path === i.href ? "bg-surface-2 text-accent" : "text-fg")}
                      >
                        {t(`items.${i.key}`)}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </motion.aside>
        </>
      )}
      </AnimatePresence>

      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}
